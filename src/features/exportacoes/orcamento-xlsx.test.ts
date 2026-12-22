import ExcelJS from "exceljs";
import { expect, it } from "vitest";
import type { OrcamentoExportado } from "@/features/resultado/orcamento";
import { metaExemplo } from "@/test/dashboard-exemplo";
import { gerarOrcamentoXlsx } from "./orcamento-xlsx";

const soma = (orcado: number, pago: number, aPagar: number, previsao = 0, pedidos = 0) => ({ orcado, pago, aPagar, previsao, pedidos });
const item = (nome: string, codigo: string, etapaId: string, s: ReturnType<typeof soma>) => ({ ...s, natureza: "direto" as const, etapaId, linha: `i:1:${codigo}`, codigo, nome, unidadeCodigo: "1", unidadeNome: "Torre A" });

it("todas as etapas e todos os itens, na ordem do orçamento, com saldo, percentual e totais", async () => {
  const d = {
    obra: { codigo: "OB-1", suprimentosLidoEm: new Date("2026-12-21T10:00:00Z") },
    unidade: undefined,
    etapas: [
      { ...soma(100_00, 60_00, 50_00, 20_00, 15_00), etapaId: "a", codigo: "01", nome: "Fundação", natureza: "direto" },
      { ...soma(200_00, 0, 0), etapaId: "b", codigo: "02", nome: "Estrutura", natureza: "direto" },
    ],
    itens: [item("Formas", "02.001", "b", soma(200_00, 0, 0)), item("Estacas", "01.001", "a", soma(100_00, 60_00, 50_00, 20_00, 15_00))],
    total: soma(300_00, 60_00, 50_00, 20_00, 15_00),
  } as unknown as OrcamentoExportado;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await gerarOrcamentoXlsx(d, metaExemplo)) as unknown as ExcelJS.Buffer);
  expect(wb.worksheets.map((w) => w.name)).toEqual(["Por etapa", "Por item", "Filtros"]);

  const linha = (aba: string, n: number) => (wb.getWorksheet(aba)!.getRow(n).values as ExcelJS.CellValue[]).slice(1);
  expect(linha("Por etapa", 2)).toEqual(["Custo direto", "01", "Fundação", 100, 60, 30, 20, 15, 125, -25, 1.25]);
  // Os itens seguem a ordem das etapas, não a em que vieram.
  expect([linha("Por item", 2)[3], linha("Por item", 3)[3]]).toEqual(["Estacas", "Formas"]);
  expect(linha("Por item", 2).slice(0, 5)).toEqual(["Custo direto", "Fundação", "01.001", "Estacas", "Torre A"]);
  const total = wb.getWorksheet("Por item")!.getRow(4);
  expect(total.getCell("G").value).toMatchObject({ result: 60 });
  expect(total.getCell("F").value).toMatchObject({ formula: "SUM(F2:F3)", result: 300 });
  expect(total.getCell("J").value).toMatchObject({ result: 15 }); // pedidos e contratos
  expect(total.getCell("K").value).toMatchObject({ result: 125 }); // comprometido
  const notas = wb.getWorksheet("Filtros")!.getColumn(1).values.join(" ");
  expect(notas).toMatch(/o que falta entregar ou medir dos pedidos e contratos/);
});

it("obra sem orçamento: saldo e percentual em branco, sem negativo em vermelho", async () => {
  const gasto = soma(0, 60_00, 50_00);
  const d = { obra: { codigo: "OB-2", suprimentosLidoEm: null }, etapas: [{ ...gasto, etapaId: null, codigo: null, nome: "Sem etapa", natureza: "direto" }], itens: [], total: gasto } as unknown as OrcamentoExportado;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await gerarOrcamentoXlsx(d, metaExemplo)) as unknown as ExcelJS.Buffer);
  const ws = wb.getWorksheet("Por etapa")!;
  for (const n of [2, 3]) expect(["I", "J", "K"].map((c) => ws.getRow(n).getCell(c).value).map((v) => (v && typeof v === "object" && "result" in v ? v.result : v)), `linha ${n}`).toEqual([110, null, null]);
  expect(wb.getWorksheet("Filtros")!.getColumn(1).values.join(" ")).toMatch(/Esta obra não traz pedidos nem contratos/);
});
