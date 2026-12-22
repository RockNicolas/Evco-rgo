import ExcelJS from "exceljs";
import { type LinhaEtapa, type Soma, comprometido, saldo } from "@/features/resultado/calculos";
import { oQueEhComprometido } from "@/features/resultado/lido";
import type { OrcamentoExportado } from "@/features/resultado/orcamento";
import { CUSTO_NATUREZA_LABEL } from "@/lib/domain";
import type { MetaRelatorio } from "./meta";
import { type ColunaPlanilha, FMT, abaFiltros, abaTabela, linhaDeTotais, reais } from "./xlsx-comum";

const VALORES: ColunaPlanilha[] = [
  { titulo: "Orçado", chave: "orcado", largura: 18, formato: FMT.dinheiro },
  { titulo: "Pago", chave: "pago", largura: 18, formato: FMT.dinheiro },
  { titulo: "A pagar com nota", chave: "comNota", largura: 18, formato: FMT.dinheiro },
  { titulo: "Previsão, sem nota", chave: "previsao", largura: 18, formato: FMT.dinheiro },
  { titulo: "Pedidos e contratos", chave: "pedidos", largura: 18, formato: FMT.dinheiro },
  { titulo: "Comprometido", chave: "comprometido", largura: 18, formato: FMT.dinheiro },
  { titulo: "Saldo", chave: "saldo", largura: 18, formato: FMT.dinheiro },
  { titulo: "% comprometido", chave: "pct", largura: 17, formato: FMT.percentual },
];

/** Sem nenhum orçado, o saldo fica em branco: não há com o que comparar. */
const valores = (s: Soma, total: Soma) => ({
  orcado: reais(s.orcado),
  pago: reais(s.pago),
  comNota: reais(s.aPagar - s.previsao),
  previsao: reais(s.previsao),
  pedidos: reais(s.pedidos),
  comprometido: reais(comprometido(s)),
  saldo: total.orcado > 0 ? reais(saldo(s)) : null,
  pct: s.orcado > 0 ? comprometido(s) / s.orcado : null,
});

function totais(ws: ExcelJS.Worksheet, linhas: number, total: Soma, chave: string) {
  if (linhas === 0) return;
  const v = valores(total, total);
  const somas = (["orcado", "pago", "comNota", "previsao", "pedidos", "comprometido", "saldo"] as const).flatMap((c) => (v[c] === null ? [] : [{ chave: c, total: v[c] }]));
  linhaDeTotais(ws, 2, linhas + 1, somas, { chave, texto: "Total" }).getCell("pct").value = v.pct;
}

/** A aba com o orçado, o pago e o assumido de cada etapa: a mesma no Orçamento e no RGO do mês. */
export function abaPorEtapa(wb: ExcelJS.Workbook, etapas: readonly LinhaEtapa[], total: Soma) {
  const ws = abaTabela(wb, "Por etapa", [{ titulo: "Custo", chave: "natureza", largura: 16 }, { titulo: "Código", chave: "codigo", largura: 12 }, { titulo: "Etapa", chave: "etapa", largura: 38 }, ...VALORES]);
  for (const e of etapas) ws.addRow({ natureza: CUSTO_NATUREZA_LABEL[e.natureza], codigo: e.codigo, etapa: e.nome, ...valores(e, total) });
  totais(ws, etapas.length, total, "etapa");
}

/** O orçamento da obra em duas tabelas: por etapa e por item, cada uma com o que foi pago e assumido. */
export async function gerarOrcamentoXlsx(d: OrcamentoExportado, meta: MetaRelatorio): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "EVCO";
  wb.created = meta.geradoEm;
  wb.title = meta.titulo;

  abaPorEtapa(wb, d.etapas, d.total);

  const nomeDaEtapa = new Map(d.etapas.map((e) => [e.etapaId, e]));
  const ordem = new Map(d.etapas.map((e, i) => [`${e.natureza}:${e.etapaId}`, i]));
  const posicao = (i: OrcamentoExportado["itens"][number]) => ordem.get(`${i.natureza}:${i.etapaId}`) ?? ordem.size;
  const itens = abaTabela(wb, "Por item", [
    { titulo: "Custo", chave: "natureza", largura: 16 },
    { titulo: "Etapa", chave: "etapa", largura: 30 },
    { titulo: "Código", chave: "codigo", largura: 14 },
    { titulo: "Item", chave: "item", largura: 44 },
    { titulo: "Unidade", chave: "unidade", largura: 22 },
    ...VALORES,
  ]);
  // `sort` é estável: dentro da etapa continua a ordem da EDT.
  for (const i of [...d.itens].sort((a, b) => posicao(a) - posicao(b))) {
    itens.addRow({ natureza: CUSTO_NATUREZA_LABEL[i.natureza], etapa: nomeDaEtapa.get(i.etapaId)?.nome, codigo: i.codigo, item: i.nome, unidade: i.unidadeNome ?? (i.unidadeCodigo || null), ...valores(i, d.total) });
  }
  totais(itens, d.itens.length, d.total, "item");

  const info = abaFiltros(wb, "Filtros", meta);
  info.addRow([]);
  const saldoOuNao = d.total.orcado > 0 ? "Saldo é o orçado menos o comprometido: negativo quer dizer que passou do orçado." : "Sem orçamento não há saldo nem percentual: as duas colunas ficam em branco.";
  for (const nota of [oQueEhComprometido([d.obra]), saldoOuNao]) {
    info.addRow([nota]).font = { italic: true, color: { argb: "FF6B7280" } };
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
