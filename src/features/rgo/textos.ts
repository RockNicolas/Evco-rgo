import { type Mes, hojeEmSaoPaulo, mesDe, mesPorExtenso } from "@/features/dashboards/periodo";
import { passouDoOrcado, somar } from "@/features/resultado/calculos";
import { oQueEhComprometido, textoDaLeitura } from "@/features/resultado/lido";
import { formatDateBR } from "@/lib/dates";
import { formatBRL, formatDecimalBR } from "@/lib/money";
import { formatPct } from "@/lib/percent";
import { type LinhaDoQuadro, resultadoDoRgo } from "./calculos";
import { type Foto, fotoCompleta } from "./foto";
import type { RgoDoMes } from "./queries";

/** As frases e os números do RGO, escritos do mesmo jeito na tela e no PDF (só caracteres que o PDF tem). */

/** "2026-11" → "Novembro". */
export function nomeDoMes(mes: Mes): string {
  const nome = mesPorExtenso(mes).split(" ")[0]!;
  return nome[0]!.toUpperCase() + nome.slice(1);
}

export type Unidade = { rotulo: string; texto: (centavos: number) => string };

/** O RGO mostra o valor cheio, com centavos, em qualquer tamanho. */
export function unidadeDoRgo(): Unidade {
  return { rotulo: "R$", texto: formatDecimalBR };
}

const SEM_VALOR = "-";

export const textoDoValor = (l: LinhaDoQuadro, valor: number | null, u: Unidade): string => (valor === null ? SEM_VALOR : l.tipo === "pct" ? formatPct(valor, 1) : u.texto(valor));

/** Quanto mudou no mês: "+1.158,36", "-60,00", "+4,0 pontos". */
export function textoDaMudanca(l: LinhaDoQuadro, u: Unidade): string {
  if (l.noMes === null) return SEM_VALOR;
  const texto = l.tipo === "pct" ? formatPct(l.noMes, 1).replace("%", " pontos") : u.texto(l.noMes);
  return l.noMes > 0 && !/^0(,0+)?( pontos)?$/.test(texto) ? `+${texto}` : texto;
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

/** Quanto a etapa passou: "R$ 236.009,83, 13,6%". Sem orçado próprio, só o valor. */
export const textoDoExcesso = (e: { excesso: number; orcado: number }): string =>
  `${formatBRL(e.excesso)}${e.orcado > 0 ? `, ${formatPct(Math.round((e.excesso / e.orcado) * 10_000), 1)}` : ""}`;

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
  if (!fotoCompleta(r.foto)) frases.push("Este fechamento é anterior ao retrato da obra: datas, receita, resultado, apropriação e suprimentos não estavam guardados.");
  else if (r.foto.suprimentos && r.mes < mesDe(hojeEmSaoPaulo()) && !r.fechamento)
    frases.push("Solicitações, atrasos e o que falta entregar são da leitura de hoje: o EVCO não guarda o estoque de compras de um mês que ainda não foi fechado.");
  frases.push(oQueEhComprometido([{ suprimentosLidoEm: r.foto.comPedidos ? new Date(r.foto.ate) : null }]));
  frases.push(
    r.fechamento
      ? "Mês fechado não muda: estes são os números do dia do fechamento. O que mudou depois entra no mês seguinte."
      : "Quando o mês é fechado, o EVCO guarda os números daquele dia. O que mudar depois entra no mês seguinte.",
  );
  return frases;
}

/** Datas da obra no retrato, ou o que o cadastro ainda não informou. */
export function textoDoPrazo(foto: Foto): string | null {
  if (!foto.obra) return null;
  const { dataInicio, dataFimPrevista } = foto.obra;
  if (!dataInicio && !dataFimPrevista) return "Início e término ainda não informados.";
  return [dataInicio && `Início ${formatDateBR(dataInicio)}`, dataFimPrevista && `término previsto ${formatDateBR(dataFimPrevista)}`].filter(Boolean).join(", ") + ".";
}

export type NumeroDoRetrato = { rotulo: string; valor: string; detalhe?: string; alerta?: boolean };

/** Os números da decisão: receita, custo no fim, resultado e o que já foi assumido. */
export function numerosDoRetrato(foto: Foto): NumeroDoRetrato[] {
  const r = resultadoDoRgo(foto);
  const soma = somar(foto.etapas);
  const fisico = foto.fisico;
  return [
    {
      rotulo: foto.receita?.contratada == null && r?.receita != null ? "Receita prevista" : "Receita contratada",
      valor: r?.receita == null ? "Não informada" : formatBRL(r.receita),
      detalhe: foto.receita ? `Recebido: ${formatBRL(foto.receita.recebida)}` : undefined,
    },
    {
      rotulo: "Custo previsto no fim",
      valor: r?.custo == null ? "Sem orçado" : formatBRL(r.custo),
      detalhe: soma.orcado > 0 ? `Orçado: ${formatBRL(soma.orcado)}` : undefined,
    },
    {
      rotulo: "Resultado previsto",
      valor: r?.resultado == null ? "Sem previsão" : formatBRL(r.resultado),
      detalhe: r?.bps == null ? undefined : `${formatPct(r.bps, 1)} da receita`,
      alerta: r?.resultado != null && r.resultado < 0,
    },
    {
      rotulo: "Avanço físico",
      valor: fisico?.executado == null ? "Sem medição" : formatPct(fisico.executado, 1),
      detalhe: [
        fisico?.previsto != null && `Previsto: ${formatPct(fisico.previsto, 1)}`,
        soma.orcado > 0 && `Pago do orçado: ${formatPct(Math.round((soma.pago / soma.orcado) * 10_000), 1)}`,
      ]
        .filter(Boolean)
        .join(". ") || undefined,
    },
  ];
}
