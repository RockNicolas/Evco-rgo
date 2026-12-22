import type { AppContext } from "@/features/auth/context";
import { nomeNaTela, resumirNomes } from "@/features/contas/colunas";
import { type FiltrosAPagar, type FiltrosPagas, periodoDasPagas, rotuloDoPrazo } from "@/features/contas/filtros";
import { type Conta, type OpcoesContas, carregarContasAPagar, carregarContasPagas, contasParaExportar } from "@/features/contas/queries";
import { mesPorExtenso } from "@/features/dashboards/periodo";
import { SEM_ETAPA } from "@/features/resultado/constantes";
import type { MetaRelatorio } from "./meta";

export type PedidoDeContas = { tela: "a_pagar"; filtros: FiltrosAPagar } | { tela: "pagas"; filtros: FiltrosPagas };

/** O que as telas de contas mostram, já em rótulo e número: o Excel e o PDF só desenham. Valores em centavos. */
export type RelatorioContas = {
  tela: PedidoDeContas["tela"];
  titulo: string;
  filtros: MetaRelatorio["filtros"];
  /** Título da lista, como na tela: o prazo ou o mês escolhido. */
  filtroDaLista: string;
  contas: Conta[];
  soma: number;
  resumo: { rotulo: string; valor: number }[];
  /** O gráfico da tela em números: por prazo (a pagar) ou por mês (pagas). */
  quadro: { titulo: string; coluna: string; series: string[]; linhas: { rotulo: string; valores: number[] }[] };
  /** Só em contas pagas: baixas do mês em que o dinheiro não saiu do caixa. */
  foraDaSoma: { tipo: string; quantidade: number; valor: number }[];
  observacoes: string[];
  opcoes: OpcoesContas;
};

/** Os filtros em texto, com nomes (nunca ids) e só o que o usuário pode ver. */
export function descreverFiltrosContas(
  f: { empresa?: string; obra?: string; unidade?: string; etapa?: string; q?: string; fornecedor?: string[]; referente?: string[] },
  op: OpcoesContas,
): MetaRelatorio["filtros"] {
  const obra = op.obras.find((o) => o.id === f.obra);
  const empresa = obra?.empresaNome ?? op.empresas.find((e) => e.id === f.empresa)?.nome;
  const itens = [
    { rotulo: "Empresa", valor: empresa ?? (f.empresa ? "(não disponível)" : "Todas as que você acompanha") },
    { rotulo: "Obra", valor: obra ? `${obra.codigo} ${obra.nome}` : f.obra ? "(não disponível)" : "Todas as obras" },
  ];
  if (f.unidade) itens.push({ rotulo: "Unidade", valor: op.unidades.find((u) => u.codigo === f.unidade)?.nome ?? f.unidade });
  if (f.etapa) itens.push({ rotulo: "Etapa", valor: f.etapa === SEM_ETAPA ? "Sem etapa" : (op.etapas.find((e) => e.id === f.etapa)?.nome ?? "(não disponível)") });
  if (f.q) itens.push({ rotulo: "Busca", valor: f.q });
  if (f.fornecedor) itens.push({ rotulo: "Fornecedor", valor: resumirNomes(f.fornecedor.map(nomeNaTela), 4) });
  if (f.referente) itens.push({ rotulo: "Referente a", valor: resumirNomes(f.referente, 4) });
  return itens;
}

const foraDoCusto = (valor: number) => (valor === 0 ? [] : [{ rotulo: "Deste total, fora do custo da obra (como devolução a sócios)", valor }]);

export type ResultadoDoRelatorio = { ok: true; relatorio: RelatorioContas } | { ok: false; total: number };

/** Monta o relatório com os MESMOS números e filtros da tela. Acima do limite de contas, devolve só quantas são. */
export async function montarRelatorioDeContas(ctx: AppContext, pedido: PedidoDeContas, hoje: string, limite: number): Promise<ResultadoDoRelatorio> {
  const lista = await contasParaExportar(ctx, pedido.tela === "a_pagar" ? { ...pedido, hoje } : pedido, limite);
  if (lista.excedeLimite) return { ok: false, total: lista.total };
  const comum = { contas: lista.contas, soma: lista.soma, opcoes: lista.opcoes };

  if (pedido.tela === "a_pagar") {
    const d = await carregarContasAPagar(ctx, pedido.filtros, hoje);
    return {
      ok: true,
      relatorio: {
        ...comum,
        tela: "a_pagar",
        titulo: "Contas a pagar",
        filtroDaLista: rotuloDoPrazo(d.filtros.prazo),
        filtros: [
          ...descreverFiltrosContas(d.filtros, d.opcoes),
          ...(d.filtros.tipo ? [{ rotulo: "Tipo", valor: d.filtros.tipo === "nota" ? "Com nota" : "Previsão, sem nota" }] : []),
          { rotulo: "Contas listadas", valor: rotuloDoPrazo(d.filtros.prazo) },
        ],
        resumo: [
          { rotulo: "Vencidas", valor: d.totais.vencidas },
          { rotulo: "Com nota", valor: d.totais.comNota },
          { rotulo: "Previsão, sem nota", valor: d.totais.previsao },
          { rotulo: "Total em aberto", valor: d.totais.total },
          ...foraDoCusto(d.totais.foraDoCusto),
        ],
        quadro: {
          titulo: "Em aberto por prazo",
          coluna: "Prazo",
          series: ["Com nota", "Previsão, sem nota"],
          linhas: d.prazos.faixas.map((x) => ({ rotulo: x.rotulo, valores: [x.efetivo, x.previsao] })),
        },
        foraDaSoma: [],
        observacoes: [
          "Os totais e o quadro por prazo mostram tudo o que está em aberto; a lista traz só o prazo escolhido.",
          ...(d.prazos.semVencimento === 0 ? [] : ["Contas sem data de vencimento entram no total, mas não no quadro por prazo."]),
        ],
      },
    };
  }

  const d = await carregarContasPagas(ctx, pedido.filtros, hoje);
  const mes = mesPorExtenso(d.filtros.mes);
  const periodo = periodoDasPagas(d.filtros);
  return {
    ok: true,
    relatorio: {
      ...comum,
      tela: "pagas",
      titulo: "Contas pagas",
      filtroDaLista: `Pagamentos ${periodo}`,
      filtros: [...descreverFiltrosContas(d.filtros, d.opcoes), { rotulo: "Pagamentos", valor: periodo }],
      resumo: [{ rotulo: `Pago em ${mes}`, valor: d.totais.doMes }, { rotulo: "Pago até hoje", valor: d.totais.pago }, ...foraDoCusto(d.totais.foraDoCusto), { rotulo: "Orçado", valor: d.totais.orcado }],
      quadro: { titulo: "Pago por mês", coluna: "Mês", series: ["Pago"], linhas: d.meses.map((m) => ({ rotulo: mesPorExtenso(m.mes), valores: [m.valor] })) },
      foraDaSoma: d.foraDaSoma,
      observacoes: ["O mês é o do pagamento, não o da competência.", ...(d.foraDaSoma.length === 0 ? [] : ["Fora da soma: baixas em que o dinheiro não saiu do caixa."])],
    },
  };
}
