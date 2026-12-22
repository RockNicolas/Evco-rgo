import type { AvancoUpsert } from "@/features/avanco/upsert";
import { listarMeses, somaMeses } from "./erp/periodos";
import type { AvancoErp } from "./erp/tipos";

/** Até este dia, a medição do mês anterior ainda pode mudar: ele é lido de novo. */
const DIA_DO_FECHAMENTO = 10;

/**
 * De quais meses buscar o avanço. Cada mês custa uma consulta por obra, então o dia a dia lê só o mês
 * corrente; o anterior entra no começo do mês ou quando ainda não se conhece o acumulado dele.
 */
export function mesesDoAvanco(hoje: string, op: { historica: boolean; mesesAvanco: number; conheceAnterior: boolean }): string[] {
  const atual = hoje.slice(0, 7);
  if (op.historica) return listarMeses(somaMeses(atual, -op.mesesAvanco), atual);
  return Number(hoje.slice(8, 10)) <= DIA_DO_FECHAMENTO || !op.conheceAnterior ? [somaMeses(atual, -1), atual] : [atual];
}

/** Acumulado do mês em pontos-base (10000 = 100%). */
export type AcumuladoMes = { competencia: string; planejadoBps: number; realizadoBps: number };

/**
 * Junta o avanço das obras do ERP que formam a MESMA obra no EVCO: soma os valores e só depois divide,
 * para uma obra pequena não pesar igual a uma grande. Mês em que alguma delas não foi lida fica de fora
 * (o percentual sairia errado).
 */
export function combinarAvanco(leituras: AvancoErp[]): AcumuladoMes[] {
  const obras = new Set(leituras.map((l) => l.obraOrigemId)).size;
  const meses = new Map<string, { n: number; orcado: number; planejado: number; realizado: number }>();
  for (const l of leituras) {
    const m = meses.get(l.competencia) ?? { n: 0, orcado: 0, planejado: 0, realizado: 0 };
    meses.set(l.competencia, { n: m.n + 1, orcado: m.orcado + l.orcadoCentavos, planejado: m.planejado + l.planejadoCentavos, realizado: m.realizado + l.realizadoCentavos });
  }
  const bps = (parte: number, total: number) => Math.min(10_000, Math.max(0, Math.round((parte / total) * 10_000)));
  return [...meses.entries()]
    .filter(([, m]) => m.n === obras && m.orcado > 0)
    .map(([competencia, m]) => ({ competencia, planejadoBps: bps(m.planejado, m.orcado), realizadoBps: bps(m.realizado, m.orcado) }))
    .sort((a, b) => a.competencia.localeCompare(b.competencia));
}

/**
 * Série mensal a partir dos acumulados de fim de mês: o "no mês" é a diferença para o mês anterior
 * (nunca negativo). `anterior` é o acumulado do mês antes do primeiro; sem ele, o primeiro mês serve só
 * de referência e não é devolvido (a não ser que seja o único). O planejamento do ERP entra como versão
 * 1 (a 0 fica para a linha de base importada por planilha).
 */
export function serieDeAvanco(obraId: string, acumulados: AcumuladoMes[], anterior: Omit<AcumuladoMes, "competencia"> | null = null): AvancoUpsert[] {
  const ordenados = [...acumulados].sort((x, y) => x.competencia.localeCompare(y.competencia));
  const referencia = anterior ?? (ordenados.length > 1 ? ordenados.shift()! : { planejadoBps: 0, realizadoBps: 0 });
  const resultado: AvancoUpsert[] = [];
  let ultimo: Omit<AcumuladoMes, "competencia"> = referencia;
  for (const a of ordenados) {
    resultado.push(
      { obraId, competencia: a.competencia, tipo: "planejado", versao: 1, pctAcumBps: a.planejadoBps, pctMesBps: Math.max(0, a.planejadoBps - ultimo.planejadoBps) },
      { obraId, competencia: a.competencia, tipo: "realizado", versao: 0, pctAcumBps: a.realizadoBps, pctMesBps: Math.max(0, a.realizadoBps - ultimo.realizadoBps) },
    );
    ultimo = a;
  }
  return resultado;
}
