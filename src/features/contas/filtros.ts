import { z } from "zod";
import { FAIXAS_VENCIMENTO, type FaixaId } from "@/features/dashboards/faixas";
import { type Mes, adicionarMeses, mesDe, mesPorExtenso, mesValido, mesesEntre, primeiroDiaDoMes, somarDias, ultimoDiaDoMes } from "@/features/dashboards/periodo";
import { SEM_ETAPA } from "@/features/resultado/constantes";
import type { Params } from "@/lib/url";
import { type FiltroDaLista, type Intervalo, MAX_NOMES, ORDEM_PADRAO, ORDENS, type TelaDeContas, intervaloEmTexto, intervaloNaUrl, lerIntervalo, resumirNomes, semLimites } from "./colunas";

/**
 * Filtros das telas Contas a pagar e Contas pagas, vindos da URL. Valor inválido é descartado.
 *
 * Os da barra do alto valem para a tela inteira. Os do alto das colunas (nomes, datas e ordem) recortam só
 * a lista, como o prazo e o mês: os totais e o gráfico continuam com tudo.
 */
const nomes = z
  .union([z.string().transform((v) => [v]), z.array(z.string())])
  .transform((lista) => [...new Set(lista.filter((v) => v.trim() !== "" && v.length <= 200))].slice(0, MAX_NOMES))
  .transform((lista) => (lista.length > 0 ? lista : undefined))
  .optional()
  .catch(undefined);

const intervalo = z.string().transform((texto, ctx) => {
  const lido = lerIntervalo(texto);
  if (lido) return lido;
  ctx.addIssue({ code: "custom", message: "Período inválido" });
  return z.NEVER;
});

const comuns = {
  empresa: z.string().trim().min(1).max(120).optional().catch(undefined),
  obra: z.uuid().optional().catch(undefined),
  unidade: z.string().trim().min(1).max(60).optional().catch(undefined),
  etapa: z.union([z.uuid(), z.literal(SEM_ETAPA)]).optional().catch(undefined),
  q: z.string().trim().min(1).max(120).optional().catch(undefined),
  fornecedor: nomes,
  referente: nomes,
  ordem: z.enum(ORDENS).optional().catch(undefined),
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
  .object({
    ...comuns,
    tipo: z.enum(["nota", "previsao"]).optional().catch(undefined),
    /** Um dos prazos da tela ou as datas escolhidas no alto da coluna Vencimento. */
    prazo: z.union([z.enum(PRAZOS), intervalo.transform((i) => (semLimites(i) ? ("todas" as const) : i))]).catch(PRAZO_PADRAO),
  })
  .transform(soComObra);
export type FiltrosAPagar = z.infer<typeof filtrosAPagarSchema>;

const filtrosPagasSchema = z.object({ ...comuns, mes: z.union([z.string().refine(mesValido), intervalo]).optional().catch(undefined) }).transform(soComObra);
export type FiltrosPagas = Omit<z.infer<typeof filtrosPagasSchema>, "mes"> & {
  mes: Mes;
  /** Datas escolhidas no alto da coluna, no lugar do mês. Sem limites = todos os meses. */
  periodo?: Intervalo;
};

export function resolverPagas(bruto: unknown, hoje: string): FiltrosPagas {
  const { mes, ...f } = filtrosPagasSchema.parse(bruto ?? {});
  if (typeof mes !== "object") return { ...f, mes: mes ?? mesDe(hoje) };
  // Os cartões e o gráfico continuam por mês: vale o mês em que o período termina, no máximo o de hoje.
  return { ...f, mes: mesDe(mes.ate && mes.ate < hoje ? mes.ate : hoje), periodo: mes };
}

const paramsComuns = (tela: TelaDeContas, f: FiltrosAPagar | FiltrosPagas) => ({
  empresa: f.empresa,
  obra: f.obra,
  unidade: f.unidade,
  etapa: f.etapa,
  q: f.q,
  fornecedor: f.fornecedor,
  referente: f.referente,
  ordem: f.ordem === ORDEM_PADRAO[tela] ? undefined : f.ordem,
});

/** O que a URL precisa ter para a tela voltar igual, sem a página; o que é padrão fica de fora. */
export const paramsAPagar = (f: FiltrosAPagar) => ({
  ...paramsComuns("a_pagar", f),
  tipo: f.tipo,
  prazo: typeof f.prazo === "object" ? intervaloNaUrl(f.prazo) : f.prazo === PRAZO_PADRAO ? undefined : f.prazo,
});
export const paramsPagas = (f: FiltrosPagas, hoje: string) => ({
  ...paramsComuns("pagas", f),
  mes: f.periodo ? intervaloNaUrl(f.periodo) : f.mes === mesDe(hoje) ? undefined : f.mes,
});

/** Vencimentos de um prazo, em datas (limites inclusivos). Sem limites = inclui o que não tem vencimento. */
export function intervaloDoPrazo(prazo: Prazo | Intervalo, hoje: string): Intervalo {
  if (typeof prazo === "object") return prazo;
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
export const intervaloDasPagas = (f: Pick<FiltrosPagas, "mes" | "periodo">): Intervalo => f.periodo ?? { de: primeiroDiaDoMes(f.mes), ate: ultimoDiaDoMes(f.mes) };

/** O que a lista mostra, por extenso: o título dela na tela e nos arquivos. */
export const rotuloDoPrazo = (prazo: Prazo | Intervalo): string => (typeof prazo === "object" ? `Vencimento ${intervaloEmTexto(prazo)}` : PRAZO_ROTULO[prazo]);
/** Completa "Pagamentos ...": "de setembro de 2026", "de 10/09/2026 a 20/09/2026". */
export const periodoDasPagas = (f: Pick<FiltrosPagas, "mes" | "periodo">): string => (f.periodo ? intervaloEmTexto(f.periodo) : `de ${mesPorExtenso(f.mes)}`);

/** Os filtros ligados no alto das colunas, na ordem delas. */
function filtrosDaLista(f: { fornecedor?: string[]; referente?: string[] }, coluna: string, datas: Intervalo | undefined, sem: Params): FiltroDaLista[] {
  const ligados: FiltroDaLista[] = [];
  if (datas && !semLimites(datas)) ligados.push({ campo: "data", coluna, escolha: intervaloEmTexto(datas), sem });
  // `null`, e não `undefined`: isto atravessa para o navegador, e o React não manda `undefined`.
  if (f.fornecedor) ligados.push({ campo: "fornecedor", coluna: "Fornecedor", escolha: resumirNomes(f.fornecedor), sem: { fornecedor: null } });
  if (f.referente) ligados.push({ campo: "referente", coluna: "Referente a", escolha: resumirNomes(f.referente), sem: { referente: null } });
  return ligados;
}
/** Sem as datas, a tela volta ao prazo com que abre. */
export const filtrosDaListaAPagar = (f: FiltrosAPagar) => filtrosDaLista(f, "Vencimento", typeof f.prazo === "object" ? f.prazo : undefined, { prazo: null });
/** Sem as datas, a tela volta ao mês em que elas terminavam. */
export const filtrosDaListaPagas = (f: FiltrosPagas, hoje: string) => filtrosDaLista(f, "Pago em", f.periodo, { mes: paramsPagas({ ...f, periodo: undefined }, hoje).mes ?? null });

export const MESES_DO_GRAFICO = 12;

/** Os 12 meses do gráfico: até o mês atual ou, se o escolhido ficar de fora, em volta dele. */
export function mesesDoGrafico(escolhido: Mes, hoje: string): Mes[] {
  const atual = mesDe(hoje);
  const inicioPadrao = adicionarMeses(atual, -(MESES_DO_GRAFICO - 1));
  const fim = escolhido > atual ? escolhido : escolhido >= inicioPadrao ? atual : adicionarMeses(escolhido, 5);
  return mesesEntre(adicionarMeses(fim, -(MESES_DO_GRAFICO - 1)), fim);
}
