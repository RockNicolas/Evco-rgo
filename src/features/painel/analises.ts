import { mesDe, mesPorExtenso } from "@/features/dashboards/periodo";
import { type LinhaEtapa, acimaDoOrcado, comprometido, passouDoOrcado, saldo, somar } from "@/features/resultado/calculos";
import { formatDateBR } from "@/lib/dates";
import { formatBRLCurto } from "@/lib/money";
import { formatPct } from "@/lib/percent";
import { type CaixaPrevisto, type SituacaoFisica, estaAtrasada } from "./calculos";

export type Analise = { tom: "alerta" | "bom"; titulo: string; detalhe: string; destino: "orcamento" | "a_pagar" | "avanco" | "caixa" | "suprimentos" };

/** O que os pedidos e contratos da obra têm a dizer além do valor que somam. */
export type ComprasDaObra = {
  /** Saldo que não somou por parecer já previsto no contas a pagar, sem certeza (ver features/suprimentos/conta). */
  emDuvida: number;
  /** Pedidos com entrega atrasada e quanto falta entregar neles. */
  atrasados: number;
  porEntregar: number;
};
export const SEM_COMPRAS: ComprasDaObra = { emDuvida: 0, atrasados: 0, porEntregar: 0 };

const MINIMO_NA_FAIXA = 3;

/** "2027-03-10" → "março": o ano fica de fora porque os prazos aqui são curtos. */
const nomeDoMes = (data: string) => mesPorExtenso(mesDe(data)).split(" ")[0]!;
/** Diferença entre os percentuais como a tela os mostra (sem casas): 45% menos 39% são 6 pontos. */
const pontos = (de: number, ate: number) => {
  const p = Math.max(1, Math.round(ate / 100) - Math.round(de / 100));
  return `${p} ${p === 1 ? "ponto" : "pontos"}`;
};

/**
 * O que o diretor precisa saber sem ler o painel inteiro: primeiro os problemas, do mais caro de ignorar
 * para o menos; sobrando lugar, o que está bem. O que não dá para avaliar (sem avanço, sem orçamento, sem
 * receita) não vira nem alerta nem elogio.
 */
export function analisarObra(e: {
  etapas: readonly LinhaEtapa[];
  fisico: SituacaoFisica | null;
  caixa: CaixaPrevisto | null;
  /** Contas a pagar em aberto com vencimento anterior a hoje. */
  vencidas: number;
  compras: ComprasDaObra;
}): Analise[] {
  const alertas: Analise[] = [];
  const bons: Analise[] = [];

  const total = somar(e.etapas);
  if (passouDoOrcado(total)) {
    alertas.push({ tom: "alerta", titulo: "Obra acima do orçado", detalhe: `O comprometido passou ${formatBRLCurto(-saldo(total))}, ${formatPct(Math.round((-saldo(total) / total.orcado) * 10_000), 1)} do orçado.`, destino: "orcamento" });
  }

  const acima = acimaDoOrcado(e.etapas);
  const comOrcado = e.etapas.some((x) => x.etapaId !== null && x.orcado > 0);
  if (acima.length > 0) {
    const pior = acima[0]!;
    const outras = acima.length - 1;
    alertas.push({
      tom: "alerta",
      titulo: `${pior.nome} acima do orçado`,
      detalhe: `Passou ${formatBRLCurto(pior.excesso)}, ${formatPct(Math.round((pior.excesso / pior.orcado) * 10_000), 1)} da etapa.${outras > 0 ? ` Mais ${outras} ${outras === 1 ? "etapa passou" : "etapas passaram"}.` : ""}`,
      destino: "orcamento",
    });
  } else if (comOrcado) {
    bons.push({ tom: "bom", titulo: "Etapas dentro do orçado", detalhe: "Nenhuma etapa passou do que foi orçado.", destino: "orcamento" });
  }

  const { fisico } = e;
  const mes = fisico && nomeDoMes(`${fisico.mes}-01`);
  if (estaAtrasada(fisico)) {
    alertas.push({ tom: "alerta", titulo: "Obra atrás do previsto", detalhe: `Faltaram ${pontos(fisico.executado, fisico.previsto)} em ${mes}.`, destino: "avanco" });
  } else if (fisico && fisico.previsto !== null) {
    bons.push({ tom: "bom", titulo: "Obra em dia com o previsto", detalhe: `${formatPct(fisico.executado, 0)} executado em ${mes}.`, destino: "avanco" });
  }

  const { negativo = null, saldoHoje = 0 } = e.caixa ?? {};
  if (negativo && saldoHoje < 0) {
    const piora = negativo.pior < saldoHoje ? ` Chega a ${formatBRLCurto(-negativo.pior)} em ${formatDateBR(negativo.em)}.` : "";
    alertas.push({ tom: "alerta", titulo: "Pagou mais do que recebeu", detalhe: `Faltam ${formatBRLCurto(-saldoHoje)} hoje.${piora}`, destino: "caixa" });
  } else if (negativo) {
    alertas.push({ tom: "alerta", titulo: `Caixa negativo em ${nomeDoMes(negativo.desde)}`, detalhe: `Faltam ${formatBRLCurto(-negativo.pior)} até ${formatDateBR(negativo.em)}.`, destino: "caixa" });
  } else if (e.caixa && (saldoHoje !== 0 || e.caixa.entra !== 0 || e.caixa.sai !== 0)) {
    bons.push({ tom: "bom", titulo: "Caixa positivo por 120 dias", detalhe: "O que entra cobre o que vence no período.", destino: "caixa" });
  }

  if (e.vencidas > 0) alertas.push({ tom: "alerta", titulo: "Contas vencidas em aberto", detalhe: `${formatBRLCurto(e.vencidas)} já passaram do vencimento.`, destino: "a_pagar" });

  const { emDuvida, atrasados, porEntregar } = e.compras;
  if (atrasados > 0) {
    alertas.push({ tom: "alerta", titulo: "Entregas atrasadas", detalhe: `${atrasados === 1 ? "1 pedido passou" : `${atrasados} pedidos passaram`} da data, com ${formatBRLCurto(porEntregar)} por entregar.`, destino: "suprimentos" });
  }

  const soltas = e.etapas.filter((x) => x.etapaId === null);
  const semEtapa = soltas.reduce((s, x) => s + Math.max(0, comprometido(x) - x.orcado), 0);
  if (semEtapa > 0 && comOrcado) {
    const detalhe = soltas.some((x) => x.orcado > 0) ? "além do que foi orçado sem etapa" : "não têm etapa do orçamento";
    alertas.push({ tom: "alerta", titulo: "Custo fora das etapas", detalhe: `${formatBRLCurto(semEtapa)} ${detalhe}.`, destino: "orcamento" });
  }
  if (emDuvida > 0) {
    alertas.push({ tom: "alerta", titulo: "Compras a conferir", detalhe: `${formatBRLCurto(emDuvida)} parecem já estar no contas a pagar e não foram somados de novo.`, destino: "suprimentos" });
  }

  return [...alertas, ...bons.slice(0, Math.max(0, MINIMO_NA_FAIXA - alertas.length))];
}
