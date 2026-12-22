import { and, eq, sql } from "drizzle-orm";
import { esquecerDesvinculadas, marcarLeitura, recalcularCompromissos } from "@/features/suprimentos/recalcular";
import { integracaoObra } from "@/server/db/schema";
import { ErroCredenciais } from "../erp/http";
import type { CompromissoErp, DetalheCompromissoErp } from "../erp/tipos";
import { mensagemDeErro } from "../sienge/adapter";
import { type ContextoSync, type Tx, ehLimiteDeUso, listaTexto } from "./contexto";
import { passouDoLimite } from "./lancamentos";
import { diaEmBrasilia } from "./planejamento";

export const LIMITES = {
  /**
   * O detalhe de um pedido gasta uma consulta mais duas por item. Na primeira leitura são muitos: passado este tempo,
   * o resto fica para a próxima execução (que não pode encontrar esta ainda rodando).
   */
  minutosDeDetalhe: 15,
  /** Títulos de medições já liberadas: uma consulta por medição, então só algumas por execução. */
  liberacoes: 30,
  /** O pedido com entrega parcial é relido quando chega nota do fornecedor e, de todo modo, a cada tantos dias. */
  diasSemReler: 7,
};

/**
 * Pedidos, contratos, medições e solicitações, uma obra do EVCO por vez, começando pela que está há mais tempo sem
 * leitura (se a cota acabar no meio, a próxima execução continua das que faltaram). Cada obra é lida uma vez por
 * dia, ou de novo assim que chega uma nota de compra ou medição: sem isso, a mesma compra contaria como nota no
 * contas a pagar e como saldo do pedido. `sempre` força a leitura.
 */
export async function sincronizarSuprimentos(c: ContextoSync, op: { sempre: boolean }): Promise<void> {
  if (!c.config.sincronizarSuprimentos) return;
  await esquecerDesvinculadas(c.db, c.integracaoId);

  const vinculos = await c.db
    .select({ idOrigem: integracaoObra.idOrigem, obraId: integracaoObra.obraId, lidoEm: integracaoObra.suprimentosLidoEm })
    .from(integracaoObra)
    .where(eq(integracaoObra.integracaoId, c.integracaoId))
    .orderBy(sql`${integracaoObra.suprimentosLidoEm} asc nulls first`, integracaoObra.idOrigem);
  const porObra = new Map<string, typeof vinculos>();
  for (const v of vinculos) porObra.set(v.obraId, [...(porObra.get(v.obraId) ?? []), v]);

  const leitura = new LeituraSuprimentos(c, op.sempre);
  let lidas = 0;
  for (const [obraId, origens] of porObra) {
    const deHoje = origens.every((o) => o.lidoEm && diaEmBrasilia(o.lidoEm) === c.hoje);
    if (!op.sempre && deHoje && !(await leitura.chegouNota(obraId, new Date(Math.min(...origens.map((o) => o.lidoEm!.getTime())))))) continue;

    let completa = true;
    for (const { idOrigem } of origens) {
      try {
        if (!(await leitura.obra(idOrigem, obraId))) completa = false;
      } catch (erro) {
        if (ehLimiteDeUso(erro)) throw erro;
        // As contas foram lidas com o mesmo usuário: falta a permissão destes recursos, e é igual para todas as obras.
        if (erro instanceof ErroCredenciais) {
          c.diario.add("aviso", "O usuário da API não tem acesso a pedidos de compra, contratos, medições ou solicitações. Libere esses recursos para ele no ERP ou desligue a leitura deles na integração.");
          c.cont.erros++;
          return;
        }
        c.diario.add("aviso", `Obra ${idOrigem}: pedidos e contratos não sincronizados (${mensagemDeErro(erro)}).`);
        c.cont.erros++;
        completa = false;
      }
    }
    if (completa) {
      await c.db
        .update(integracaoObra)
        .set({ suprimentosLidoEm: new Date() })
        .where(and(eq(integracaoObra.integracaoId, c.integracaoId), eq(integracaoObra.obraId, obraId)));
      await marcarLeitura(c.db, [obraId]);
      lidas++;
    }
    await c.salvar();
  }
  if (leitura.adiados > 0) c.diario.add("info", `${leitura.adiados} pedido(s) ou contrato(s) ficaram para a próxima sincronização: ainda sem os itens do orçamento e, se já tiveram entrega ou medição, sem o saldo.`);
  c.diario.add("info", leitura.abertos + lidas > 0 ? `Pedidos e contratos lidos de ${lidas} obra(s): ${leitura.abertos} em aberto, ${leitura.solicitacoes} item(ns) solicitado(s).` : "Pedidos e contratos já tinham sido lidos hoje.");
}

/** O que já está gravado de um compromisso, para decidir se o detalhe precisa ser lido de novo. */
type Gravado = { id_origem: string; assinatura: string; detalhado: boolean; /** Milissegundos. */ lido_em: number };

class LeituraSuprimentos {
  abertos = 0;
  solicitacoes = 0;
  adiados = 0;
  private liberacoes = 0;
  private readonly fim = Date.now() + LIMITES.minutosDeDetalhe * 60_000;

  constructor(
    private readonly c: ContextoSync,
    private readonly sempre: boolean,
  ) {}

  /** Entrou no contas a pagar uma nota de compra ou medição depois da última leitura desta obra. */
  async chegouNota(obraId: string, desde: Date): Promise<boolean> {
    const r = await this.c.db.execute(sql`select 1 from lancamento where obra_id = ${obraId}::uuid and integracao_id = ${this.c.integracaoId}::uuid
      and tipo = 'custo' and not is_previsao and modulo_origem in ('AC', 'ME') and created_at > ${desde.toISOString()}::timestamptz limit 1`);
    return r.rows.length > 0;
  }

  /** Lê uma obra do ERP. Devolve false se algum detalhe ficou para a próxima execução. */
  async obra(obraOrigem: string, obraId: string): Promise<boolean> {
    const { adapter, diario, cont } = this.c;
    const lote = await adapter.listarCompromissos(obraOrigem);
    for (const aviso of lote.descartados) {
      diario.add("aviso", `Obra ${obraOrigem}: ${aviso}`);
      cont.erros++;
    }
    // A lista é paginada: um registro pode vir nas duas páginas se o ERP mudar no meio da leitura.
    const lista = await this.comFornecedor([...new Map(lote.compromissos.map((x) => [x.idOrigem, x])).values()]);
    cont.lidos += lista.length + lote.descartados.length;
    this.abertos += lista.length;

    const gravados = await this.gravados(obraOrigem);
    await this.c.db.transaction(async (tx) => {
      await this.gravarCabecalhos(tx, obraOrigem, obraId, lista);
      await this.gravarMedicoes(tx, lista);
      // Um registro ilegível continua existindo no ERP: sem saber qual é, nada é apagado.
      if (lote.descartados.length === 0) await this.varrer(tx, obraOrigem, lista, gravados.size);
      // A conta acompanha cada gravação: a leitura leva minutos, pode cair no meio e as telas não esperam por ela.
      await recalcularCompromissos(tx, [obraId]);
      await marcarLeitura(tx, [obraId]);
    });

    const notas = await this.notasPorCredor(obraId);
    // Primeiro o que nunca foi detalhado, depois o que mudou e por fim as releituras; o de maior valor na frente.
    const ordem = (x: CompromissoErp) => {
      const antes = gravados.get(x.idOrigem);
      return !antes?.detalhado ? 0 : antes.assinatura !== x.assinatura ? 1 : this.relerEntregas(x, antes, notas) ? 2 : 3;
    };
    const ler = lista.map((x) => ({ x, vez: ordem(x) })).filter((i) => i.vez < 3).sort((a, b) => a.vez - b.vez || b.x.totalCentavos - a.x.totalCentavos);
    cont.ignorados += lista.length - ler.length;
    let adiados = 0;
    for (const { x } of ler) {
      if (Date.now() > this.fim) {
        adiados++;
        continue;
      }
      const detalhe = await adapter.detalharCompromisso(x);
      for (const aviso of detalhe.avisos) diario.add("aviso", `Obra ${obraOrigem}: ${aviso}`);
      await this.c.db.transaction(async (tx) => {
        await this.gravarDetalhe(tx, x, detalhe);
        await recalcularCompromissos(tx, [obraId]);
      });
      cont.gravados++;
    }
    this.adiados += adiados;
    await this.lerLiberacoes(lista);
    await this.gravarSolicitacoes(obraOrigem, obraId);
    return adiados === 0;
  }

  private async gravados(obraOrigem: string): Promise<Map<string, Gravado>> {
    const r = await this.c.db.execute(sql`select id_origem, assinatura, detalhado, (extract(epoch from lido_em) * 1000)::float8 as lido_em from compromisso
      where integracao_id = ${this.c.integracaoId}::uuid and obra_origem = ${obraOrigem}`);
    return new Map((r.rows as Gravado[]).map((g) => [g.id_origem, g]));
  }

  /**
   * A lista de pedidos só traz o código do fornecedor. O nome vem do contas a pagar, de outra compra dele ou do que
   * já estava gravado.
   */
  private async comFornecedor(lista: CompromissoErp[]): Promise<CompromissoErp[]> {
    const semNome = [...new Set(lista.flatMap((x) => (x.fornecedor === null && x.fornecedorOrigem ? [x.fornecedorOrigem] : [])))];
    if (semNome.length === 0) return lista;
    const nomes = new Map(lista.flatMap((x) => (x.fornecedor && x.fornecedorOrigem ? [[x.fornecedorOrigem, x.fornecedor] as const] : [])));
    const daBase = await this.c.db.execute(sql`
      select distinct on (codigo) codigo, nome from (
        select credor_origem as codigo, contraparte as nome, created_at as em from lancamento where integracao_id = ${this.c.integracaoId}::uuid and credor_origem in ${listaTexto(semNome)} and contraparte is not null
        union all
        select fornecedor_origem, fornecedor, created_at from compromisso where integracao_id = ${this.c.integracaoId}::uuid and fornecedor_origem in ${listaTexto(semNome)} and fornecedor is not null
      ) x order by codigo, em desc`);
    for (const { codigo, nome } of daBase.rows as { codigo: string; nome: string }[]) if (!nomes.has(codigo)) nomes.set(codigo, nome);
    return lista.map((x) => (x.fornecedor ? x : { ...x, fornecedor: nomes.get(x.fornecedorOrigem ?? "") ?? null }));
  }

  /**
   * Grava a lista inteira antes dos detalhes: se a cota acabar no meio, nenhuma compra some da tela. O saldo de quem
   * ainda não teve o detalhe lido só é conhecido se nada foi entregue ou medido; o de quem já teve fica como estava.
   */
  private async gravarCabecalhos(tx: Tx, obraOrigem: string, obraId: string, lista: CompromissoErp[]): Promise<void> {
    if (lista.length === 0) return;
    // Mudou de obra no ERP: a linha antiga sai, senão a compra continuaria somando na obra errada.
    await tx.execute(sql`delete from compromisso where integracao_id = ${this.c.integracaoId}::uuid and obra_origem <> ${obraOrigem} and id_origem in ${listaTexto(lista.map((x) => x.idOrigem))}`);
    const linhas = lista.map((x) => {
      const conhecido = x.intacto && x.obrasAtendidas === 1;
      return {
        tipo: x.tipo,
        id_origem: x.idOrigem,
        numero: x.numero,
        fornecedor_origem: x.fornecedorOrigem,
        fornecedor: x.fornecedor,
        descricao: x.descricao,
        data: x.data,
        prazo: x.prazo,
        situacao: x.situacao,
        atrasado: x.atrasado,
        iniciado: !x.intacto,
        valor: x.totalCentavos,
        saldo: conhecido ? x.totalCentavos : 0,
        saldo_conhecido: conhecido,
        titulo_previsao: x.tituloPrevisao,
        contrato: x.contrato,
        aditivos: x.aditivos,
        aditivos_centavos: x.aditivosCentavos,
      };
    });
    await tx.execute(sql`
      insert into compromisso (empresa_id, obra_id, integracao_id, obra_origem, tipo, id_origem, numero, fornecedor_origem, fornecedor, descricao, data, prazo, situacao,
        atrasado, iniciado, valor_centavos, saldo_centavos, saldo_conhecido, titulo_previsao, contrato, aditivos, aditivos_centavos)
      select ${this.c.empresaId}, ${obraId}::uuid, ${this.c.integracaoId}::uuid, ${obraOrigem}, n.tipo, n.id_origem, n.numero, n.fornecedor_origem, n.fornecedor, n.descricao, n.data, n.prazo, n.situacao,
        n.atrasado, n.iniciado, n.valor, n.saldo, n.saldo_conhecido, n.titulo_previsao, n.contrato, n.aditivos, n.aditivos_centavos
      from jsonb_to_recordset(${JSON.stringify(linhas)}::jsonb) as n(tipo compromisso_tipo, id_origem text, numero text, fornecedor_origem text, fornecedor text, descricao text, data date, prazo date,
        situacao compra_situacao, atrasado boolean, iniciado boolean, valor bigint, saldo bigint, saldo_conhecido boolean, titulo_previsao text, contrato text, aditivos int, aditivos_centavos bigint)
      on conflict (integracao_id, id_origem) do update set
        numero = excluded.numero, fornecedor_origem = excluded.fornecedor_origem, fornecedor = excluded.fornecedor, data = excluded.data,
        descricao = coalesce(excluded.descricao, compromisso.descricao), prazo = coalesce(excluded.prazo, compromisso.prazo),
        situacao = excluded.situacao, atrasado = excluded.atrasado, iniciado = excluded.iniciado, titulo_previsao = excluded.titulo_previsao, contrato = excluded.contrato,
        aditivos = excluded.aditivos, aditivos_centavos = excluded.aditivos_centavos,
        valor_centavos = case when compromisso.detalhado then compromisso.valor_centavos else excluded.valor_centavos end,
        saldo_centavos = case when compromisso.detalhado then compromisso.saldo_centavos else excluded.saldo_centavos end,
        saldo_conhecido = compromisso.detalhado or excluded.saldo_conhecido, updated_at = now()`);
    // Toda compra com saldo tem ao menos uma fatia: é por elas que as telas somam. Sem o detalhe, uma só, sem item.
    const provisorias = sql`select c.id from compromisso c where c.integracao_id = ${this.c.integracaoId}::uuid and c.obra_origem = ${obraOrigem} and not c.detalhado`;
    await tx.execute(sql`delete from compromisso_apropriacao where compromisso_id in (${provisorias})`);
    await tx.execute(sql`
      insert into compromisso_apropriacao (empresa_id, obra_id, compromisso_id, saldo_centavos)
      select c.empresa_id, c.obra_id, c.id, c.saldo_centavos from compromisso c where c.saldo_centavos <> 0 and c.id in (${provisorias})`);
  }

  /** As medições vêm na lista. Os títulos já descobertos ficam. */
  private async gravarMedicoes(tx: Tx, lista: CompromissoErp[]): Promise<void> {
    const contratos = lista.filter((x) => x.tipo === "contrato");
    if (contratos.length === 0) return;
    const linhas = contratos.flatMap((x) =>
      [...new Map(x.medicoes.map((m) => [m.numero, m])).values()].map((m) => ({ id_origem: x.idOrigem, numero: m.numero, data: m.data, vencimento: m.vencimento, valor: m.valorCentavos, a_liberar: m.aLiberarCentavos, situacao: m.situacao, finalizada: m.finalizada })),
    );
    const novas = sql`jsonb_to_recordset(${JSON.stringify(linhas)}::jsonb) as n(id_origem text, numero int, data date, vencimento date, valor bigint, a_liberar bigint, situacao compra_situacao, finalizada boolean)`;
    await tx.execute(sql`
      delete from medicao m using compromisso c
      where c.id = m.compromisso_id and c.integracao_id = ${this.c.integracaoId}::uuid and c.id_origem in ${listaTexto(contratos.map((x) => x.idOrigem))}
        and not exists (select 1 from ${novas} where n.id_origem = c.id_origem and n.numero = m.numero)`);
    await tx.execute(sql`
      insert into medicao (empresa_id, obra_id, compromisso_id, numero, data, vencimento, valor_centavos, a_liberar_centavos, situacao, finalizada)
      select c.empresa_id, c.obra_id, c.id, n.numero, n.data, n.vencimento, n.valor, n.a_liberar, n.situacao, n.finalizada
      from ${novas} join compromisso c on c.integracao_id = ${this.c.integracaoId}::uuid and c.id_origem = n.id_origem
      on conflict (compromisso_id, numero) do update set data = excluded.data, vencimento = excluded.vencimento, valor_centavos = excluded.valor_centavos,
        a_liberar_centavos = excluded.a_liberar_centavos, situacao = excluded.situacao, finalizada = excluded.finalizada,
        titulos = case when excluded.finalizada then medicao.titulos end, updated_at = now()`);
  }

  /**
   * Tira o que o ERP não mostra mais em aberto: entregue, medido por inteiro, cancelado. Muitos de uma vez pode ser
   * falha do ERP; a sincronização pedida à mão confirma.
   */
  private async varrer(tx: Tx, obraOrigem: string, lista: CompromissoErp[], tinha: number): Promise<void> {
    const fora = sql`integracao_id = ${this.c.integracaoId}::uuid and obra_origem = ${obraOrigem} and id_origem not in ${listaTexto(lista.map((x) => x.idOrigem))}`;
    const [n] = (await tx.execute(sql`select count(*)::int as n from compromisso where ${fora}`)).rows as { n: number }[];
    if (!n || n.n === 0) return;
    if (!this.sempre && passouDoLimite(n.n, tinha)) {
      this.c.diario.add("aviso", `Obra ${obraOrigem}: ${n.n} pedidos e contratos de ${tinha} sumiram do ERP de uma vez. Podem ter sido encerrados ou ser uma falha do ERP: nada foi apagado. Se foram encerrados, use "Sincronizar agora" para confirmar.`);
      this.c.cont.erros++;
      return;
    }
    await tx.execute(sql`delete from compromisso where ${fora}`);
    this.c.diario.add("info", `Obra ${obraOrigem}: ${n.n} pedido(s) ou contrato(s) saíram da lista (entregues, medidos ou cancelados).`);
  }

  /** Última nota de cada fornecedor na obra: nota nova quer dizer que houve entrega. */
  private async notasPorCredor(obraId: string): Promise<Map<string, number>> {
    const r = await this.c.db.execute(sql`select credor_origem as credor, (extract(epoch from max(created_at)) * 1000)::float8 as em from lancamento
      where obra_id = ${obraId}::uuid and integracao_id = ${this.c.integracaoId}::uuid and tipo = 'custo' and not is_previsao and credor_origem is not null group by credor_origem`);
    return new Map((r.rows as { credor: string; em: number }[]).map((x) => [x.credor, x.em]));
  }

  /** A lista de pedidos não mostra entregas: com entrega parcial, a assinatura igual não garante o mesmo saldo. */
  private relerEntregas(x: CompromissoErp, antes: Gravado, notas: Map<string, number>): boolean {
    if (x.tipo !== "pedido" || x.intacto) return false;
    return this.sempre || (notas.get(x.fornecedorOrigem ?? "") ?? 0) > antes.lido_em || Date.now() - antes.lido_em > LIMITES.diasSemReler * 86_400_000;
  }

  private async gravarDetalhe(tx: Tx, x: CompromissoErp, d: DetalheCompromissoErp): Promise<void> {
    const [linha] = (
      await tx.execute(sql`
        update compromisso set valor_centavos = ${d.valorCentavos}::bigint, saldo_centavos = ${d.saldoCentavos}::bigint, a_liberar_centavos = ${d.aLiberarCentavos}::bigint,
          saldo_conhecido = ${d.saldoConhecido}, descricao = coalesce(${d.descricao}::text, descricao), prazo = ${d.prazo}::date, detalhado = ${d.saldoConhecido},
          assinatura = ${x.assinatura}, lido_em = now(), updated_at = now()
        where integracao_id = ${this.c.integracaoId}::uuid and id_origem = ${x.idOrigem} returning id`)
    ).rows as { id: string }[];
    if (!linha) return;
    await tx.execute(sql`delete from compromisso_apropriacao where compromisso_id = ${linha.id}::uuid`);
    if (d.fatias.length === 0) return;
    await tx.execute(sql`
      insert into compromisso_apropriacao (empresa_id, obra_id, compromisso_id, unidade_codigo, unidade_nome, item_codigo, saldo_centavos)
      select c.empresa_id, c.obra_id, c.id, n.unidade_codigo, n.unidade_nome, n.item_codigo, n.saldo
      from jsonb_to_recordset(${JSON.stringify(d.fatias.map((f) => ({ unidade_codigo: f.unidadeCodigo, unidade_nome: f.unidadeNome, item_codigo: f.itemCodigo, saldo: f.saldoCentavos })))}::jsonb)
        as n(unidade_codigo text, unidade_nome text, item_codigo text, saldo bigint)
      join compromisso c on c.id = ${linha.id}::uuid`);
  }

  /** Quais títulos cada medição liberada gerou, das mais novas para as mais antigas, algumas por execução. */
  private async lerLiberacoes(lista: CompromissoErp[]): Promise<void> {
    if (this.liberacoes >= LIMITES.liberacoes) return;
    const contratos = new Map(lista.filter((x) => x.tipo === "contrato").map((x) => [x.idOrigem, x]));
    if (contratos.size === 0) return;
    const r = await this.c.db.execute(sql`select m.id, m.numero, c.id_origem from medicao m join compromisso c on c.id = m.compromisso_id
      where c.integracao_id = ${this.c.integracaoId}::uuid and c.id_origem in ${listaTexto([...contratos.keys()])} and m.finalizada and m.titulos is null
      order by m.data desc nulls last, m.numero desc limit ${LIMITES.liberacoes - this.liberacoes}`);
    for (const m of r.rows as { id: string; numero: number; id_origem: string }[]) {
      this.liberacoes++;
      const titulos = await this.c.adapter.lerTitulosDaMedicao(contratos.get(m.id_origem)!, m.numero);
      await this.c.db.execute(sql`update medicao set titulos = array(select jsonb_array_elements_text(${JSON.stringify(titulos)}::jsonb)), updated_at = now() where id = ${m.id}::uuid`);
    }
  }

  /** As solicitações abertas são trocadas inteiras: não entram em conta nenhuma. */
  private async gravarSolicitacoes(obraOrigem: string, obraId: string): Promise<void> {
    const itens = await this.c.adapter.lerSolicitacoes(obraOrigem);
    this.solicitacoes += itens.length;
    this.c.cont.lidos += itens.length;
    const linhas = itens.map((s) => ({ id_origem: s.idOrigem, numero: s.numero, item: s.item, descricao: s.descricao, quantidade: s.quantidade, unidade_medida: s.unidadeMedida, estimado: s.estimadoCentavos, situacao: s.situacao }));
    await this.c.db.transaction(async (tx) => {
      await tx.execute(sql`delete from solicitacao_compra where integracao_id = ${this.c.integracaoId}::uuid and obra_origem = ${obraOrigem}`);
      if (linhas.length === 0) return;
      await tx.execute(sql`
        insert into solicitacao_compra (empresa_id, obra_id, integracao_id, obra_origem, id_origem, numero, item, descricao, quantidade, unidade_medida, estimado_centavos, situacao)
        select ${this.c.empresaId}, ${obraId}::uuid, ${this.c.integracaoId}::uuid, ${obraOrigem}, n.id_origem, n.numero, n.item, n.descricao, n.quantidade, n.unidade_medida, n.estimado, n.situacao
        from jsonb_to_recordset(${JSON.stringify(linhas)}::jsonb) as n(id_origem text, numero text, item int, descricao text, quantidade double precision, unidade_medida text, estimado bigint, situacao compra_situacao)
        on conflict (integracao_id, id_origem) do nothing`);
    });
  }
}
