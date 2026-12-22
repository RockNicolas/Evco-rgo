import { z } from "zod";
import { FAIXAS_VENCIMENTO, type FaixaId } from "@/features/dashboards/faixas";
import { type Mes, adicionarMeses, mesDe, mesValido, mesesEntre, somarDias } from "@/features/dashboards/periodo";
import { SEM_ETAPA } from "@/features/resultado/constantes";

/** Filtros das telas Contas a pagar e Contas pagas, vindos da URL. Valor inválido é descartado. */
const comuns = {
  empresa: z.string().trim().min(1).max(120).optional().catch(undefined),
  obra: z.uuid().optional().catch(undefined),
  unidade: z.string().trim().min(1).max(60).optional().catch(undefined),
  etapa: z.union([z.uuid(), z.literal(SEM_ETAPA)]).optional().catch(undefined),
  q: z.string().trim().min(1).max(120).optional().catch(undefined),
  pagina: z.coerce.number().int().min(1).max(100_000).catch(1),
};

/** Unidade e etapa são de UMA obra: sem obra escolhida, não filtram nada. */
const soComObra = <T extends { obra?: string; unidade?: string; etapa?: string }>(f: T): T => (f.obra ? f : { ...f, unidade: undefined, etapa: undefined });

const FAIXAS = FAIXAS_VENCIMENTO.map((f) => f.id) as [FaixaId, ...FaixaId[]];

/** `proximos` = vencidas + próximos 30 dias: é o que a tela mostra ao abrir. */
export const PRAZO_PADRAO = "proximos";
export const PRAZOS = [PRAZO_PADRAO, "todas", ...FAIXAS] as const;
export type Prazo = (typeof PRAZOS)[number];
export const PRAZO_ROTULO: Record<Prazo, string> = {
  proximos: "Vencidas e próximos 30 dias",
  todas: "Todas em aberto",
  ...(Object.fromEntries(FAIXAS_VENCIMENTO.map((f) => [f.id, f.rotulo])) as Record<FaixaId, string>),
};

export const filtrosAPagarSchema = z
  .object({ ...comuns, tipo: z.enum(["nota", "previsao"]).optional().catch(undefined), prazo: z.enum(PRAZOS).catch(PRAZO_PADRAO) })
  .transform(soComObra);
export type FiltrosAPagar = z.infer<typeof filtrosAPagarSchema>;

const mes = z.string().refine(mesValido);
export const filtrosPagasSchema = z.object({ ...comuns, mes: mes.optional().catch(undefined) }).transform(soComObra);
export type FiltrosPagas = Omit<z.infer<typeof filtrosPagasSchema>, "mes"> & { mes: Mes };

export const resolverPagas = (bruto: unknown, hoje: string): FiltrosPagas => {
  const f = filtrosPagasSchema.parse(bruto ?? {});
  return { ...f, mes: f.mes ?? mesDe(hoje) };
};

/** Vencimentos de um prazo, em datas (limites inclusivos). Sem limites = inclui o que não tem vencimento. */
export function intervaloDoPrazo(prazo: Prazo, hoje: string): { de?: string; ate?: string } {
  if (prazo === "todas") return {};
  if (prazo === "proximos") return { ate: somarDias(hoje, 30) };
  const i = FAIXAS_VENCIMENTO.findIndex((f) => f.id === prazo);
  const anterior = FAIXAS_VENCIMENTO[i - 1]?.limite;
  const { limite } = FAIXAS_VENCIMENTO[i]!;
  return {
    ...(anterior === undefined ? {} : { de: somarDias(hoje, anterior + 1) }),
    ...(Number.isFinite(limite) ? { ate: somarDias(hoje, limite) } : {}),
  };
}

export const MESES_DO_GRAFICO = 12;

/** Os 12 meses do gráfico: até o mês atual ou, se o escolhido ficar de fora, em volta dele. */
export function mesesDoGrafico(escolhido: Mes, hoje: string): Mes[] {
  const atual = mesDe(hoje);
  const inicioPadrao = adicionarMeses(atual, -(MESES_DO_GRAFICO - 1));
  const fim = escolhido > atual ? escolhido : escolhido >= inicioPadrao ? atual : adicionarMeses(escolhido, 5);
  return mesesEntre(adicionarMeses(fim, -(MESES_DO_GRAFICO - 1)), fim);
}
