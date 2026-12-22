import { type Mes, hojeEmSaoPaulo, mesDe, mesPorExtenso } from "@/features/dashboards/periodo";
import { passouDoOrcado, somar } from "@/features/resultado/calculos";
import { oQueEhComprometido, textoDaLeitura } from "@/features/resultado/lido";
import { formatDateBR } from "@/lib/dates";
import { formatBRL, formatBRLCurto, formatMil, formatReais } from "@/lib/money";
import { formatPct } from "@/lib/percent";
import type { LinhaDoQuadro } from "./calculos";
import type { Foto } from "./foto";
import type { RgoDoMes } from "./queries";

/** As frases e os números do RGO, escritos do mesmo jeito na tela e no PDF (só caracteres que o PDF tem). */

/** "2026-11" → "Novembro". */
export function nomeDoMes(mes: Mes): string {
  const nome = mesPorExtenso(mes).split(" ")[0]!;
  return nome[0]!.toUpperCase() + nome.slice(1);
}

export type Unidade = { rotulo: string; texto: (centavos: number) => string };

/** Uma unidade para o RGO inteiro: em milhares quando há valor de 1 milhão para cima, senão em reais. */
export function unidadeDoRgo(linhas: readonly LinhaDoQuadro[]): Unidade {
  const maior = Math.max(0, ...linhas.filter((l) => l.tipo === "dinheiro").flatMap((l) => [Math.abs(l.anterior ?? 0), Math.abs(l.atual ?? 0)]));
  return maior >= 1_000_000_00 ? { rotulo: "R$ mil", texto: formatMil } : { rotulo: "R$", texto: formatReais };
}

const SEM_VALOR = "-";

export const textoDoValor = (l: LinhaDoQuadro, valor: number | null, u: Unidade): string => (valor === null ? SEM_VALOR : l.tipo === "pct" ? formatPct(valor, 1) : u.texto(valor));

/** Quanto mudou no mês: "+1.158", "-60", "+4,0 pontos". */
export function textoDaMudanca(l: LinhaDoQuadro, u: Unidade): string {
  if (l.noMes === null) return SEM_VALOR;
  const texto = l.tipo === "pct" ? formatPct(l.noMes, 1).replace("%", " pontos") : u.texto(l.noMes);
  return l.noMes > 0 && !/^0(,0)?( pontos)?$/.test(texto) ? `+${texto}` : texto;
}

export const tituloDoRgo = (mes: Mes): string => `RGO de ${mesPorExtenso(mes)}`;

/** De quando são os números e se eles ainda mudam. */
export function situacaoDoRgo(r: Pick<RgoDoMes, "mes" | "fechamento" | "foto">, hoje: string): string {
  const leitura = r.foto.erpLidoEm && textoDaLeitura(new Date(r.foto.erpLidoEm), null);
  const quando = r.fechamento
    ? `Fechado em ${formatDateBR(hojeEmSaoPaulo(r.fechamento.em))} por ${r.fechamento.por}.`
    : r.mes >= mesDe(hoje)
      ? `Mês em andamento: posição de ${formatDateBR(r.foto.ate)}.`
      : "Mês aberto: os números mudam até alguém fechar.";
  return leitura ? `${quando} ${leitura}.` : quando;
}

/** Quanto a etapa passou: "R$ 236 mil, 13,6%". Sem orçado próprio, só o valor. */
export const textoDoExcesso = (e: { excesso: number; orcado: number }): string =>
  `${formatBRLCurto(e.excesso)}${e.orcado > 0 ? `, ${formatPct(Math.round((e.excesso / e.orcado) * 10_000), 1)}` : ""}`;

/** O que dizer quando nenhuma etapa passou do orçado: o total pode ter passado mesmo assim. */
export function semEtapaAcima(foto: Foto): string {
  const total = somar(foto.etapas);
  if (total.orcado <= 0) return "A obra ainda não tem orçamento para comparar.";
  return passouDoOrcado(total) ? "Nenhuma etapa passou sozinha: o excesso vem de custos sem etapa do orçamento." : "Nenhuma etapa passou do orçado.";
}

/** O que quem lê precisa saber para não tirar a conclusão errada dos números. */
export function observacoesDoRgo(r: Pick<RgoDoMes, "mes" | "fechamento" | "foto" | "depois" | "anterior">): string[] {
  const frases: string[] = [];
  if (r.depois !== 0) frases.push(`${formatBRL(r.depois)} com data depois de ${formatDateBR(r.foto.ate)} ficaram de fora: entram no mês seguinte.`);
  if (r.anterior && !r.anterior.fechado)
    frases.push(`${nomeDoMes(r.anterior.mes)} não foi fechado no EVCO. Daquele mês só dá para refazer o que tem data, como pagamentos e recebimentos, e o resto fica sem comparação.`);
  frases.push(oQueEhComprometido([{ suprimentosLidoEm: r.foto.comPedidos ? new Date(r.foto.ate) : null }]));
  frases.push(
    r.fechamento
      ? "Mês fechado não muda: estes são os números do dia do fechamento. O que mudou depois entra no mês seguinte."
      : "Quando o mês é fechado, o EVCO guarda os números daquele dia. O que mudar depois entra no mês seguinte.",
  );
  return frases;
}
