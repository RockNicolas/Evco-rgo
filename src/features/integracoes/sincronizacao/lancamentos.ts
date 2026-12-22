import { type SQL, sql } from "drizzle-orm";
import { apropriar, gravarApropriacoes } from "@/features/lancamentos/apropriacao";
import { CONTAGEM_ZERO, type LancamentoUpsert, upsertLancamentos } from "@/features/lancamentos/upsert";
import type { LancamentoTipo } from "@/lib/domain";
import { formatBRL } from "@/lib/money";
import { classificarClasse } from "../classificar";
import { type BaixaFora, type ConsultaLancamentos, type CriterioPeriodo, type Janela, type LancamentoErp, type ParcelaErp, chaveDocumento } from "../erp/tipos";
import { mensagemDeErro } from "../sienge/adapter";
import { gravarBaixasFora } from "./baixas";
import { type ContextoSync, type Tx, ehLimiteDeUso, listaTexto, listaUuid } from "./contexto";

/** Remoção em massa na varredura é tratada como falha parcial do ERP, não como verdade. */
const VARREDURA_MIN = 20;
const VARREDURA_FRACAO = 0.5;
export const passouDoLimite = (remover: number, total: number) => remover > Math.max(VARREDURA_MIN, total * VARREDURA_FRACAO);

/** Conferência pelo número do título: títulos por consulta e consultas por execução (poupa a cota). */
const TITULOS_POR_CONSULTA = 50;
const MAX_CONFERENCIAS = 4;

const ROTULO: Record<LancamentoTipo, string> = { custo: "custos", receita: "receitas" };
const mes = (j: Janela) => (j.inicio.slice(0, 7) === j.fim.slice(0, 7) ? j.inicio.slice(0, 7) : `${j.inicio.slice(0, 7)} a ${j.fim.slice(0, 7)}`);

/** Achados da leitura que viram uma linha de resumo no diário, no fim da execução. */
export class ResumoLancamentos {
  readonly semObra = new Map<string, number>();
  readonly semVinculoOrcamento = new Map<string, number>();
  readonly semApropriacao = new Set<string>();
  readonly baixasFora: BaixaFora[] = [];
  baixasSemTipo = 0;
  apropriacoes = 0;

  relatar({ diario, cont, categorias }: ContextoSync) {
    const top = (m: Map<string, number>) =>
      `${[...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => `${k} (${n})`).join(", ")}${m.size > 8 ? "..." : ""}`;

    if (categorias.criadas > 0) diario.add("info", `${categorias.criadas} categoria(s) criada(s) a partir do plano financeiro do ERP (revise o grupo de cada uma em Categorias).`);
    if (this.apropriacoes > 0) diario.add("info", `${this.apropriacoes} apropriação(ões) a unidade e item do orçamento gravada(s).`);
    if (this.semApropriacao.size > 0) diario.add("aviso", `${this.semApropriacao.size} parcela(s) de custo sem apropriação ao orçamento da obra (distorção).`);
    if (this.semVinculoOrcamento.size > 0) diario.add("aviso", `Parcelas apropriadas ao orçamento de obra do ERP sem vínculo no EVCO: ${top(this.semVinculoOrcamento)}.`);
    if (this.semObra.size > 0) diario.add("aviso", `Itens ignorados por centro de custo/obra sem vínculo no EVCO: ${top(this.semObra)}.`);
    if (this.baixasSemTipo > 0) diario.add("info", `${this.baixasSemTipo} baixa(s) sem o nome do tipo no ERP foram contadas como pagamento.`);

    const porTipo = new Map<string, { conhecida: boolean; n: number; valor: number }>();
    for (const b of this.baixasFora) {
      const t = porTipo.get(b.tipo) ?? { conhecida: b.conhecida, n: 0, valor: 0 };
      porTipo.set(b.tipo, { ...t, n: t.n + 1, valor: t.valor + b.valorCentavos });
    }
    const conhecidas = [...porTipo.entries()].filter(([, t]) => t.conhecida);
    if (conhecidas.length > 0) diario.add("info", `Baixas que não são pagamento, fora do valor pago: ${conhecidas.map(([nome, t]) => `${nome} (${t.n}, ${formatBRL(t.valor)})`).join("; ")}.`);
    for (const [nome, t] of porTipo) {
      if (t.conhecida) continue;
      diario.add("aviso", `Tipo de baixa não reconhecido, NÃO contado como pago: "${nome}" (${t.n}, ${formatBRL(t.valor)}). Se for pagamento, inclua esse nome na configuração da integração.`);
      cont.erros++;
    }
  }
}

/** Chave de uma consulta por período, para retomar uma execução interrompida pela cota. */
const chaveConsulta = (tipo: LancamentoTipo, c: { criterio: CriterioPeriodo; periodo: Janela }) => `${tipo}|${c.criterio}|${c.periodo.inicio}|${c.periodo.fim}`;

/**
 * Lê e grava os lançamentos de um tipo. Cada consulta é gravada numa transação própria: se cair no
 * meio, o que já foi gravado permanece. `feitas` traz as consultas de uma execução interrompida (não são
 * repetidas) e recebe as desta.
 */
export async function sincronizarLancamentos(
  c: ContextoSync,
  tipo: LancamentoTipo,
  consultas: { criterio: CriterioPeriodo; periodo: Janela }[],
  feitas: Set<string>,
  resumo: ResumoLancamentos,
): Promise<void> {
  const leitura = new Leitura(c, tipo, resumo);
  for (const consulta of consultas) {
    const chave = chaveConsulta(tipo, consulta);
    if (feitas.has(chave)) continue;
    await leitura.processar(consulta);
    feitas.add(chave);
    await c.salvar();
  }
  await leitura.varrerAusentes();
  await c.salvar();
}

class Leitura {
  /** Parcelas já lidas por inteiro nesta execução: não precisam ser gravadas de novo. */
  private readonly completas = new Set<string>();
  /** Todas as parcelas que o ERP mostrou, por qualquer consulta. */
  private readonly vistas = new Set<string>();
  /** Competências lidas por completo e sem erro: só nelas dá para dizer que uma parcela sumiu. */
  private readonly periodos: Janela[] = [];
  private readonly obraIds: string[];

  constructor(
    private readonly c: ContextoSync,
    private readonly tipo: LancamentoTipo,
    private readonly resumo: ResumoLancamentos,
  ) {
    this.obraIds = [...new Set(c.obras.values())];
  }

  /** Lançamentos deste tipo que vieram desta integração, nas obras vinculadas. */
  private get doErp(): SQL {
    return sql`l.empresa_id = ${this.c.empresaId} and l.integracao_id = ${this.c.integracaoId}::uuid and l.origem = 'erp'
      and l.tipo = ${this.tipo}::lancamento_tipo and l.obra_id in ${listaUuid(this.obraIds)}`;
  }

  /** Lê e grava uma consulta. Devolve false se alguma parcela veio ilegível. */
  async processar(consulta: ConsultaLancamentos): Promise<boolean> {
    const { cont, diario, obras } = this.c;
    const lote = await this.c.adapter.lerLancamentos(this.tipo, consulta);
    for (const aviso of lote.descartadas) {
      diario.add("aviso", aviso);
      cont.erros++;
    }
    cont.lidos += lote.descartadas.length;
    if (consulta.criterio === "competencia" && lote.parcelas.length > 0 && lote.descartadas.length === 0) this.periodos.push(consulta.periodo);

    const parcelas = this.novas(lote.parcelas, consulta.criterio !== "pagamento");
    if (parcelas.size === 0) return lote.descartadas.length === 0;

    const itens = new Map<string, LancamentoErp>();
    for (const p of parcelas.values()) for (const i of p.itens) itens.set(i.idOrigem, i);
    const mapeados = [...itens.values()].filter((i) => obras.has(i.obraOrigemId));
    cont.ignorados += itens.size - mapeados.length;

    const idsCategoria = await this.c.categorias.resolver(mapeados.map((i) => ({ codigo: i.categoria.codigo, nome: i.categoria.nome, tipo: i.tipo })));
    const linhas = mapeados.map((i) => this.paraGravar(i, idsCategoria.get(i.categoria.codigo)!));

    const r = await this.c.db.transaction(async (tx) => {
      const destino = { empresaId: this.c.empresaId, origem: "erp" as const, integracaoId: this.c.integracaoId, importacaoId: null };
      const contagem = linhas.length > 0 ? await upsertLancamentos(tx, destino, linhas.map((l) => l.lancamento)) : CONTAGEM_ZERO;
      const apropriacoes = await gravarApropriacoes(tx, destino, linhas.map((l) => ({ idOrigem: l.lancamento.idOrigem, fatias: l.fatias })));
      const varredura = await this.varrerParcelas(tx, [...parcelas.values()], linhas.map((l) => l.lancamento.idOrigem), consulta);
      await gravarBaixasFora(tx, this.c, this.tipo, [...parcelas.values()], consulta);
      return { contagem, apropriacoes, ...varredura };
    });

    cont.gravados += r.contagem.inseridos + r.contagem.atualizados;
    cont.ignorados += r.contagem.inalterados;
    this.resumo.apropriacoes += r.apropriacoes;
    const onde = `${consulta.criterio === "titulo" ? "Conferência de títulos" : `Período ${mes(consulta.periodo)}`} (${ROTULO[this.tipo]})`;
    if (r.removidos > 0) diario.add("info", `${onde}: ${r.removidos} lançamento(s) removido(s) porque mudaram no ERP (saldo quitado, baixa estornada ou apropriação refeita).`);
    if (r.bloqueados > 0) {
      diario.add("aviso", `${onde}: ${r.bloqueados} lançamento(s) de parcelas que voltaram vazias do ERP NÃO foram apagados, por serem muitos de uma vez (possível falha parcial do ERP).`);
      cont.erros++;
    }
    return lote.descartadas.length === 0;
  }

  /** As parcelas do lote que ainda não foram lidas por inteiro, com os achados anotados uma vez só. */
  private novas(lidas: ParcelaErp[], inteira: boolean): Map<string, ParcelaErp> {
    const { cont, diario, obras } = this.c;
    const parcelas = new Map<string, ParcelaErp>();
    for (const p of lidas) {
      const chave = chaveDocumento(p.documento);
      if (this.completas.has(chave)) continue;
      const repetida = parcelas.get(chave);
      parcelas.set(chave, repetida ? { ...p, itens: [...repetida.itens, ...p.itens], baixasFora: [...repetida.baixasFora, ...p.baixasFora] } : p);
    }
    for (const [chave, p] of parcelas) {
      if (inteira) this.completas.add(chave);
      if (this.vistas.has(chave)) continue;
      this.vistas.add(chave);
      cont.lidos++;
      for (const aviso of p.avisos) {
        diario.add("aviso", aviso);
        cont.erros++;
      }
      this.resumo.baixasFora.push(...p.baixasFora);
      this.resumo.baixasSemTipo += p.baixasSemTipo;
      for (const i of p.itens) if (!obras.has(i.obraOrigemId)) this.resumo.semObra.set(i.obraOrigemId, (this.resumo.semObra.get(i.obraOrigemId) ?? 0) + 1);

      const primeiro = p.itens.find((i) => obras.has(i.obraOrigemId));
      if (this.tipo !== "custo" || !primeiro) continue;
      if (primeiro.apropriacoes.length === 0) this.resumo.semApropriacao.add(chave);
      for (const obra of new Set(primeiro.apropriacoes.map((a) => a.obraOrigemId))) {
        if (!obras.has(obra)) this.resumo.semVinculoOrcamento.set(obra, (this.resumo.semVinculoOrcamento.get(obra) ?? 0) + 1);
      }
    }
    return parcelas;
  }

  private paraGravar(i: LancamentoErp, categoriaId: string) {
    const obraId = this.c.obras.get(i.obraOrigemId)!;
    const lancamento: LancamentoUpsert = {
      obraId,
      etapaId: null,
      categoriaId,
      tipo: i.tipo,
      situacao: i.situacao,
      classe: classificarClasse(i.pistaClasse, i.tipo),
      isPrevisao: i.isPrevisao,
      valorCentavos: i.valorCentavos,
      dataCompetencia: i.dataCompetencia,
      dataVencimento: i.dataVencimento,
      dataLiquidacao: i.dataLiquidacao,
      contraparte: i.contraparte,
      documento: i.documento,
      descricao: i.descricao,
      titulo: i.titulo,
      parcela: i.parcela,
      tipoBaixa: i.tipoBaixa,
      movimentaCaixa: i.movimentaCaixa,
      credorOrigem: i.credorOrigem,
      moduloOrigem: i.moduloOrigem,
      idOrigem: i.idOrigem,
    };
    // A parcela pode estar no orçamento de várias obras: aqui entram só as fatias desta.
    return { lancamento, fatias: apropriar(i.valorCentavos, i.apropriacoes.filter((a) => this.c.obras.get(a.obraOrigemId) === obraId)) };
  }

  /**
   * Apaga, das parcelas lidas agora, as linhas que elas não têm mais (saldo que foi quitado, baixa
   * estornada, apropriação refeita). A leitura por pagamento pode trazer só as baixas do período, então
   * nela saem apenas o saldo e as baixas daquele período.
   */
  private async varrerParcelas(tx: Tx, parcelas: ParcelaErp[], vigentes: string[], consulta: ConsultaLancamentos) {
    const docs = JSON.stringify(parcelas.map((p) => ({ titulo: p.documento.titulo, parcela: p.documento.parcela, vazia: p.itens.length === 0 })));
    const alcance =
      consulta.criterio === "pagamento"
        ? sql`and (l.situacao = 'a_realizar' or l.data_liquidacao between ${consulta.periodo.inicio}::date and ${consulta.periodo.fim}::date)`
        : sql``;
    const linhas = sql`from lancamento l join jsonb_to_recordset(${docs}::jsonb) as d(titulo text, parcela text, vazia boolean)
      on d.titulo = l.titulo and d.parcela = l.parcela where ${this.doErp} ${alcance}`;
    const obsoleta = sql`l.id_origem not in ${listaTexto(vigentes)}`;

    const [n] = (
      await tx.execute(sql`select count(*)::int as total, count(*) filter (where ${obsoleta})::int as obsoletas,
        count(*) filter (where ${obsoleta} and d.vazia)::int as vazias ${linhas}`)
    ).rows as { total: number; obsoletas: number; vazias: number }[];
    if (!n || n.obsoletas === 0) return { removidos: 0, bloqueados: 0 };

    // Parcela que volta sem nenhum lançamento é normal (cancelada); muitas de uma vez, não.
    const bloquear = passouDoLimite(n.vazias, n.total);
    const apagados = await tx.execute(sql`delete from lancamento where id in (select l.id ${linhas} and ${obsoleta} ${bloquear ? sql`and not d.vazia` : sql``}) returning id`);
    return { removidos: apagados.rows.length, bloqueados: bloquear ? n.vazias : 0 };
  }

  /**
   * Parcelas que o EVCO tem e o ERP não mostrou em NENHUMA consulta. Pode ser exclusão, mas também uma
   * parcela que mudou de data; por isso o título é conferido pelo número antes de apagar.
   */
  async varrerAusentes(): Promise<void> {
    if (this.periodos.length === 0) return;
    const { db, diario, cont } = this.c;
    const noPeriodo = sql`exists (select 1 from jsonb_to_recordset(${JSON.stringify(this.periodos)}::jsonb) as p(inicio date, fim date) where l.data_competencia between p.inicio and p.fim)`;
    const linhas = (
      await db.execute(sql`select l.titulo, l.parcela, count(*)::int as n from lancamento l where ${this.doErp} and ${noPeriodo} group by l.titulo, l.parcela`)
    ).rows as { titulo: string | null; parcela: string | null; n: number }[];
    const sumiu = (r: { titulo: string | null; parcela: string | null }) => r.titulo === null || !this.vistas.has(`${r.titulo}/${r.parcela}`);
    const total = linhas.reduce((s, r) => s + r.n, 0);
    const candidatas = linhas.filter(sumiu);
    if (candidatas.length === 0) return;

    const titulos = [...new Set(candidatas.flatMap((r) => (r.titulo === null ? [] : [r.titulo])))];
    const conferidos = new Set<string>();
    for (let i = 0; i < Math.min(titulos.length, TITULOS_POR_CONSULTA * MAX_CONFERENCIAS); i += TITULOS_POR_CONSULTA) {
      const parte = titulos.slice(i, i + TITULOS_POR_CONSULTA);
      try {
        if (await this.processar({ criterio: "titulo", titulos: parte })) for (const t of parte) conferidos.add(t);
      } catch (erro) {
        if (ehLimiteDeUso(erro)) throw erro;
        diario.add("aviso", `Não foi possível conferir se títulos foram excluídos no ERP (${mensagemDeErro(erro)}). Nada foi apagado.`);
        cont.erros++;
        return;
      }
    }

    const ausentes = candidatas.filter((r) => sumiu(r) && (r.titulo === null || conferidos.has(r.titulo)));
    const remover = ausentes.reduce((s, r) => s + r.n, 0);
    if (titulos.length > conferidos.size) diario.add("info", `${titulos.length - conferidos.size} título(s) de ${ROTULO[this.tipo]} a conferir ficaram para a próxima sincronização.`);
    if (remover === 0) return;
    if (passouDoLimite(remover, total)) {
      diario.add("aviso", `A varredura de ${ROTULO[this.tipo]} removidos no ERP foi BLOQUEADA por ser grande demais (${remover} de ${total} lançamentos; possível falha parcial do ERP). Nada foi apagado.`);
      cont.erros++;
      return;
    }
    const apagados = await db.execute(sql`
      delete from lancamento l using jsonb_to_recordset(${JSON.stringify(ausentes)}::jsonb) as d(titulo text, parcela text)
      where ${this.doErp} and ${noPeriodo} and l.titulo is not distinct from d.titulo and l.parcela is not distinct from d.parcela
      returning l.id`);
    await db.execute(sql`
      delete from baixa_sem_pagamento b using jsonb_to_recordset(${JSON.stringify(ausentes)}::jsonb) as d(titulo text, parcela text)
      where b.integracao_id = ${this.c.integracaoId}::uuid and b.tipo = ${this.tipo}::lancamento_tipo and b.titulo = d.titulo and b.parcela = d.parcela`);
    diario.add("info", `${apagados.rows.length} lançamento(s) de ${ROTULO[this.tipo]} removido(s) por não existirem mais no ERP.`);
  }
}
