import ExcelJS from "exceljs";
import { explicarBaixa } from "@/features/contas/baixas";
import { LANCAMENTO_CLASSE_LABEL } from "@/lib/domain";
import type { RelatorioContas } from "./contas";
import type { MetaRelatorio } from "./meta";
import { FMT, abaFiltros, abaTabela, dataExcel, linhaDeTotais, reais } from "./xlsx-comum";

/** Uma linha por documento, pronta para filtrar e somar, e uma aba com os totais da tela. */
export async function gerarContasXlsx(r: RelatorioContas, meta: MetaRelatorio): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "EVCO";
  wb.created = meta.geradoEm;
  wb.title = meta.titulo;

  const aPagar = r.tela === "a_pagar";
  const ws = abaTabela(wb, r.titulo, [
    { titulo: aPagar ? "Vencimento" : "Pago em", chave: "data", largura: 13, formato: FMT.data, alinhar: "left" },
    { titulo: "Fornecedor", chave: "fornecedor", largura: 34 },
    { titulo: "Documento", chave: "documento", largura: 18 },
    { titulo: "Título", chave: "titulo", largura: 12 },
    { titulo: "Parcela", chave: "parcela", largura: 10 },
    { titulo: "Obra", chave: "obra", largura: 12 },
    { titulo: "Nome da obra", chave: "obraNome", largura: 32 },
    { titulo: "Referente a", chave: "referente", largura: 34 },
    { titulo: "Outros itens na mesma conta", chave: "outros", largura: 13, formato: FMT.inteiro },
    { titulo: "Etapa", chave: "etapa", largura: 28 },
    ...(aPagar ? [{ titulo: "Tipo", chave: "tipo", largura: 12 }] : []),
    { titulo: "Classe", chave: "classe", largura: 18 },
    { titulo: "Valor", chave: "valor", largura: 18, formato: FMT.dinheiro },
  ]);
  for (const c of r.contas) {
    ws.addRow({
      data: dataExcel(c.data),
      fornecedor: c.contraparte,
      documento: c.documento,
      titulo: c.titulo,
      parcela: c.parcela,
      obra: c.obraCodigo,
      obraNome: c.obraNome,
      referente: c.referente,
      outros: c.outros,
      etapa: c.etapa,
      tipo: c.isPrevisao ? "Previsão" : "Nota",
      classe: LANCAMENTO_CLASSE_LABEL[c.classe],
      valor: reais(c.valor),
    });
  }
  if (r.contas.length > 0) linhaDeTotais(ws, 2, r.contas.length + 1, [{ chave: "valor", total: reais(r.soma) }], { chave: "fornecedor", texto: "Total" });

  const info = abaFiltros(wb, "Resumo", meta);
  const titulo = (celulas: string[]) => {
    info.addRow([]);
    info.addRow(celulas).font = { bold: true };
  };
  const valores = (rotulo: string, centavos: number[], fim?: string) => {
    const linha = info.addRow([rotulo, ...centavos.map(reais), fim]);
    centavos.forEach((_, i) => {
      linha.getCell(i + 2).numFmt = FMT.dinheiro;
      linha.getCell(i + 2).alignment = { horizontal: "right" };
    });
  };
  titulo(["Totais"]);
  for (const t of r.resumo) valores(t.rotulo, [t.valor]);
  titulo([r.quadro.titulo, ...r.quadro.series]);
  for (const l of r.quadro.linhas) valores(l.rotulo, l.valores);
  if (r.foraDaSoma.length > 0) {
    titulo(["Fora da soma", "Valor"]);
    for (const b of r.foraDaSoma) valores(b.quantidade > 1 ? `${b.tipo} (${b.quantidade})` : b.tipo, [b.valor], explicarBaixa(b.tipo));
  }
  info.addRow([]);
  for (const o of r.observacoes) info.addRow([o]).font = { italic: true, color: { argb: "FF6B7280" } };

  return Buffer.from(await wb.xlsx.writeBuffer());
}
