import { and, eq, inArray, sql } from "drizzle-orm";
import { upsertAvanco } from "@/features/avanco/upsert";
import { type OrcamentoItemUpsert, upsertOrcamentoItens } from "@/features/orcamento/itens-upsert";
import { type OrcamentoUpsert, upsertOrcamento } from "@/features/orcamento/upsert";
import { somarContagens } from "@/features/lancamentos/upsert";
import { avancoFisico, integracaoObra } from "@/server/db/schema";
import { type AcumuladoMes, combinarAvanco, mesesDoAvanco, serieDeAvanco } from "../avanco";
import { somaMeses } from "../erp/periodos";
import type { AvancoErp, PlanejamentoErp } from "../erp/tipos";
import { mensagemDeErro } from "../sienge/adapter";
import { type ContextoSync, ehLimiteDeUso, listaTexto } from "./contexto";

export const diaEmBrasilia = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);

/**
 * Orçamento (resumo e itens) e avanço físico, uma obra do EVCO por vez, começando pela que está há mais
 * tempo sem leitura: se a cota acabar no meio, a próxima execução continua das que faltaram. Cada obra
 * é lida uma vez por dia (`sempre` força a leitura).
 */
export async function sincronizarPlanejamento(c: ContextoSync, op: { historica: boolean; sempre: boolean }): Promise<void> {
  const { config, diario, cont } = c;
  if (!config.sincronizarOrcamento && !config.sincronizarAvanco) return;

  const vinculos = await c.db
    .select({ idOrigem: integracaoObra.idOrigem, obraId: integracaoObra.obraId, lidoEm: integracaoObra.planejamentoLidoEm })
    .from(integracaoObra)
    .where(eq(integracaoObra.integracaoId, c.integracaoId))
    .orderBy(sql`${integracaoObra.planejamentoLidoEm} asc nulls first`, integracaoObra.idOrigem);
  const porObra = new Map<string, typeof vinculos>();
  for (const v of vinculos) porObra.set(v.obraId, [...(porObra.get(v.obraId) ?? []), v]);

  let lidas = 0;
  for (const [obraId, origens] of porObra) {
    if (!op.sempre && origens.every((o) => o.lidoEm && diaEmBrasilia(o.lidoEm) === c.hoje)) continue;

    const mesAtual = c.hoje.slice(0, 7);
    const meses = config.sincronizarAvanco
      ? mesesDoAvanco(c.hoje, { historica: op.historica, mesesAvanco: config.mesesAvanco, conheceAnterior: (await acumuladoAntesDe(c, obraId, mesAtual)) !== null })
      : [];

    const avanco: AvancoErp[] = [];
    let falhou = false;
    for (const { idOrigem } of origens) {
      let p: PlanejamentoErp;
      try {
        p = await c.adapter.lerPlanejamento(idOrigem, meses);
      } catch (erro) {
        if (ehLimiteDeUso(erro)) throw erro;
        diario.add("aviso", `Obra ${idOrigem}: orçamento e avanço não sincronizados (${mensagemDeErro(erro)}).`);
        cont.erros++;
        falhou = true;
        continue;
      }
      if (config.sincronizarOrcamento) await gravarOrcamento(c, idOrigem, obraId, p);
      avanco.push(...p.avanco);
    }

    // Faltando uma das obras do ERP, o percentual sairia errado: fica o que já estava gravado.
    if (!falhou) {
      if (avanco.length > 0) await gravarAvanco(c, obraId, avanco);
      await c.db
        .update(integracaoObra)
        .set({ planejamentoLidoEm: new Date() })
        .where(and(eq(integracaoObra.integracaoId, c.integracaoId), eq(integracaoObra.obraId, obraId)));
      lidas++;
    }
    await c.salvar();
  }
  diario.add("info", lidas > 0 ? `Orçamento e avanço físico lidos de ${lidas} obra(s).` : "Orçamento e avanço físico já tinham sido lidos hoje.");
}

async function gravarOrcamento(c: ContextoSync, origemId: string, obraId: string, p: PlanejamentoErp): Promise<void> {
  if (p.orcamento.length === 0) {
    c.diario.add("info", `Obra ${origemId}: sem orçamento no ERP.`);
    return;
  }
  c.cont.lidos += p.orcamento.length;
  const versao = Math.max(...p.orcamento.map((l) => l.versao));

  const linhas: OrcamentoUpsert[] = [];
  for (const l of p.orcamento) {
    linhas.push({
      obraId,
      etapaId: l.etapa ? await c.etapas.resolver(obraId, l.etapa.codigo, l.etapa.nome) : null,
      categoriaId: await c.categorias.doGrupo(l.grupo),
      versao: l.versao,
      descricao: l.descricao,
      valorPrevistoCentavos: l.valorCentavos,
      idOrigem: `${c.integracaoId}:${l.idOrigem}`,
    });
  }
  const itens: OrcamentoItemUpsert[] = p.itens.map((i) => ({ ...i, obraId, idOrigem: `${c.integracaoId}:${i.idOrigem}` }));

  const contagem = await c.db.transaction(async (tx) => {
    const destino = { empresaId: c.empresaId, origem: "erp" as const };
    const total = somarContagens(await upsertOrcamento(tx, destino, linhas), await upsertOrcamentoItens(tx, destino, itens));
    // Só a versão atual vale; o que saiu dela no ERP sai daqui. O prefixo limita a ESTA obra do ERP: a
    // mesma obra do EVCO pode ter o orçamento de outra.
    for (const [tabela, tipo, ids] of [
      [sql`orcamento`, "bud", linhas.map((l) => l.idOrigem)],
      [sql`orcamento_item`, "item", itens.map((i) => i.idOrigem)],
    ] as const) {
      const daObra = sql`empresa_id = ${c.empresaId} and origem = 'erp' and id_origem like ${`${c.integracaoId}:${tipo}:${origemId}:%`}`;
      await tx.execute(sql`update ${tabela} set vigente = (versao = ${versao}) where ${daObra} and vigente is distinct from (versao = ${versao})`);
      await tx.execute(sql`delete from ${tabela} where ${daObra} and versao = ${versao} and id_origem not in ${listaTexto(ids)}`);
    }
    return total;
  });
  c.cont.gravados += contagem.inseridos + contagem.atualizados;
  c.cont.ignorados += contagem.inalterados;
}

async function gravarAvanco(c: ContextoSync, obraId: string, leituras: AvancoErp[]): Promise<void> {
  const acumulados = combinarAvanco(leituras);
  if (acumulados.length === 0) return;
  const serie = serieDeAvanco(obraId, acumulados, await acumuladoAntesDe(c, obraId, acumulados[0]!.competencia.slice(0, 7)));
  c.cont.lidos += serie.length;
  const r = await c.db.transaction((tx) => upsertAvanco(tx, c.empresaId, serie));
  c.cont.gravados += r.inseridos + r.atualizados;
  c.cont.ignorados += r.inalterados;
}

/**
 * Acumulado do mês anterior a `mes`, pelo que já está gravado: o do próprio mês anterior ou, se ele não
 * existir, o de `mes` menos o avanço dele. Nulo se não der para saber.
 */
async function acumuladoAntesDe(c: ContextoSync, obraId: string, mes: string): Promise<Omit<AcumuladoMes, "competencia"> | null> {
  const doMes = `${mes}-01`;
  const doAnterior = `${somaMeses(mes, -1)}-01`;
  const linhas = await c.db
    .select({ competencia: avancoFisico.competencia, tipo: avancoFisico.tipo, versao: avancoFisico.versao, noMes: avancoFisico.pctMesBps, acumulado: avancoFisico.pctAcumBps })
    .from(avancoFisico)
    .where(and(eq(avancoFisico.empresaId, c.empresaId), eq(avancoFisico.obraId, obraId), inArray(avancoFisico.competencia, [doMes, doAnterior])));
  // Mesmas versões que `serieDeAvanco` grava.
  const antes = (tipo: "planejado" | "realizado", versao: number) => {
    const linha = (competencia: string) => linhas.find((l) => l.tipo === tipo && l.versao === versao && l.competencia === competencia);
    const atual = linha(doMes);
    return linha(doAnterior)?.acumulado ?? (atual ? atual.acumulado - atual.noMes : null);
  };
  const planejadoBps = antes("planejado", 1);
  const realizadoBps = antes("realizado", 0);
  return planejadoBps === null || realizadoBps === null ? null : { planejadoBps, realizadoBps };
}
