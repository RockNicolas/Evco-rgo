import type { CriterioPeriodo, Janela } from "./tipos";

/** "2026-03" + n meses → "2026-02" etc. */
export function somaMeses(anoMes: string, n: number): string {
  const [a, m] = anoMes.split("-").map(Number) as [number, number];
  const total = a * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

export function ultimoDiaDoMes(anoMes: string): string {
  const [a, m] = anoMes.split("-").map(Number) as [number, number];
  return `${anoMes}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, "0")}`;
}

/**
 * Divide uma janela em blocos de `tamanho` meses inteiros (do primeiro ao último dia, cortados pela
 * janela nas pontas).
 */
export function dividirEmMeses(janela: Janela, tamanho = 1): Janela[] {
  const blocos: Janela[] = [];
  const primeiro = janela.inicio.slice(0, 7);
  const ultimo = janela.fim.slice(0, 7);
  for (let mes = primeiro; mes <= ultimo; mes = somaMeses(mes, tamanho)) {
    const fimDoBloco = somaMeses(mes, tamanho - 1);
    blocos.push({
      inicio: mes === primeiro ? janela.inicio : `${mes}-01`,
      fim: fimDoBloco >= ultimo ? janela.fim : ultimoDiaDoMes(fimDoBloco),
    });
  }
  return blocos;
}

/** Lista "YYYY-MM" de `de` até `ate`, inclusive. */
export function listarMeses(de: string, ate: string): string[] {
  const resultado: string[] = [];
  for (let m = de; m <= ate; m = somaMeses(m, 1)) resultado.push(m);
  return resultado;
}

export function hojeISO(agora: Date = new Date()): string {
  return agora.toISOString().slice(0, 10);
}

export type TipoJanela = "historica" | "incremental";

/**
 * Janela de uma sincronização, por competência:
 * - incremental: últimos `mesesReprocessar` meses (o que ainda muda: pagamentos, novas parcelas)
 *   até `mesesFuturos` à frente (contas a pagar/receber projetadas);
 * - histórica: desde `mesesHistorico` meses atrás.
 */
export function janelaDaSincronizacao(
  tipo: TipoJanela,
  cfg: { mesesHistorico: number; mesesReprocessar: number; mesesFuturos: number },
  hoje: string = hojeISO(),
): Janela {
  const mesAtual = hoje.slice(0, 7);
  const atras = tipo === "historica" ? cfg.mesesHistorico : cfg.mesesReprocessar;
  return { inicio: `${somaMeses(mesAtual, -atras)}-01`, fim: ultimoDiaDoMes(somaMeses(mesAtual, cfg.mesesFuturos)) };
}

/**
 * As consultas de uma sincronização, na ordem. A competência sozinha não basta: uma conta de cinco meses
 * atrás paga hoje só aparece pela data de pagamento, e uma parcela longa só aparece pelo vencimento.
 * A competência vem primeiro porque é a leitura completa do período; as outras acrescentam o que ficou
 * de fora dele.
 */
export function consultasDaSincronizacao(
  tipo: TipoJanela,
  cfg: { mesesHistorico: number; mesesReprocessar: number; mesesFuturos: number; mesesPorConsulta: number },
  hoje: string = hojeISO(),
): { criterio: CriterioPeriodo; periodo: Janela }[] {
  const janela = janelaDaSincronizacao(tipo, cfg, hoje);
  const blocos = (criterio: CriterioPeriodo, j: Janela) => dividirEmMeses(j, cfg.mesesPorConsulta).map((periodo) => ({ criterio, periodo }));
  return [...blocos("competencia", janela), ...blocos("vencimento", janela), ...blocos("pagamento", { inicio: janela.inicio, fim: hoje })];
}
