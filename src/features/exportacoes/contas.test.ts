import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import type { Conta } from "@/features/contas/queries";
import { metaExemplo } from "@/test/dashboard-exemplo";
import { type RelatorioContas, descreverFiltrosContas } from "./contas";
import { gerarContasPdf } from "./contas-pdf";
import { gerarContasXlsx } from "./contas-xlsx";

const conta = (i: number, extra: Partial<Conta> = {}): Conta => ({
  chave: `c${i}`, obraId: "o1", obraCodigo: "OB-1", obraNome: "Obra 1", data: "2027-01-10", contraparte: `Fornecedor ${i}`, documento: `NF ${i}`, titulo: "900", parcela: "1",
  referente: "Concreto usinado", outros: 0, etapa: "Estrutura", outrasEtapas: 0, isPrevisao: false, classe: "operacional", valor: 1_000_00 + i, ...extra,
});

const relatorio = (contas: Conta[], extra: Partial<RelatorioContas> = {}): RelatorioContas => ({
  tela: "a_pagar",
  titulo: "Contas a pagar",
  filtros: [],
  filtroDaLista: "Vencidas e próximos 30 dias",
  contas,
  soma: contas.reduce((s, c) => s + c.valor, 0),
  resumo: [{ rotulo: "Vencidas", valor: 0 }, { rotulo: "Com nota", valor: 1_000_00 }, { rotulo: "Previsão, sem nota", valor: 0 }, { rotulo: "Total em aberto", valor: 1_000_00 }],
  quadro: { titulo: "Em aberto por prazo", coluna: "Prazo", series: ["Com nota", "Previsão, sem nota"], linhas: [{ rotulo: "Vencidas", valores: [0, 0] }, { rotulo: "Até 30 dias", valores: [1_000_00, 250_00] }] },
  foraDaSoma: [],
  observacoes: ["Observação do relatório."],
  opcoes: { empresas: [], obras: [], unidades: [], etapas: [] },
  ...extra,
});

const abrir = async (b: Buffer) => {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(b as unknown as ExcelJS.Buffer);
  return wb;
};
const paginas = (pdf: Buffer) => Number(/\/Count\s+(\d+)/.exec(pdf.toString("latin1"))?.[1] ?? 0);
const linhas = (ws: ExcelJS.Worksheet) => ws.getSheetValues().slice(1).map((l) => (l as ExcelJS.CellValue[] | undefined)?.slice(1) ?? []);

describe("gerarContasXlsx", () => {
  it("uma linha por conta, com data e valor de verdade e o total no fim", async () => {
    const contas = [conta(1), conta(2, { data: null, contraparte: null, isPrevisao: true, outros: 2, classe: "devolucao_socio", valor: -50_00 })];
    const wb = await abrir(await gerarContasXlsx(relatorio(contas), { ...metaExemplo, titulo: "Contas a pagar" }));
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Contas a pagar", "Resumo"]);
    const ws = wb.getWorksheet("Contas a pagar")!;
    const col = (nome: string) => (ws.getRow(1).values as string[]).indexOf(nome);
    expect((ws.getCell(2, col("Vencimento")).value as Date).toISOString().slice(0, 10)).toBe("2027-01-10");
    expect(ws.getCell(2, col("Valor")).value).toBe(1000.01);
    expect(ws.getCell(3, col("Vencimento")).value).toBeNull();
    expect([ws.getCell(3, col("Tipo")).value, ws.getCell(3, col("Classe")).value, ws.getCell(3, col("Valor")).value]).toEqual(["Previsão", "Devolução a sócios", -50]);
    expect(ws.getCell(4, col("Valor")).value).toMatchObject({ result: 950.01 });
  });

  it("resumo: totais, quadro por prazo e o que ficou fora da soma, com o motivo", async () => {
    const r = relatorio([conta(1)], { tela: "pagas", titulo: "Contas pagas", foraDaSoma: [{ tipo: "Substituição", quantidade: 2, valor: 5_00 }] });
    const wb = await abrir(await gerarContasXlsx(r, { ...metaExemplo, titulo: "Contas pagas" }));
    expect(wb.getWorksheet("Contas pagas")!.getRow(1).values).not.toContain("Tipo");
    const resumo = linhas(wb.getWorksheet("Resumo")!);
    expect(resumo).toContainEqual(["Total em aberto", 1000]);
    expect(resumo).toContainEqual(["Até 30 dias", 1000, 250]);
    expect(resumo).toContainEqual(["Substituição (2)", 5, "A previsão deu lugar à nota, que entra como conta própria."]);
  });

  it("sem contas: arquivo válido, sem linha de total", async () => {
    const wb = await abrir(await gerarContasXlsx(relatorio([]), metaExemplo));
    expect(wb.getWorksheet("Contas a pagar")!.rowCount).toBe(1);
  });
});

describe("gerarContasPdf", () => {
  it("é um PDF e a lista continua em mais páginas", async () => {
    const curto = await gerarContasPdf(relatorio([conta(1)]), { ...metaExemplo, titulo: "Contas a pagar" });
    expect(curto.subarray(0, 5).toString()).toBe("%PDF-");
    expect(paginas(curto)).toBe(1);
    const longo = await gerarContasPdf(relatorio(Array.from({ length: 120 }, (_, i) => conta(i, { obraId: `o${i % 2}`, contraparte: i === 7 ? "Obra → “x” ≥ 1" : `Fornecedor ${i}` }))), metaExemplo);
    expect(paginas(longo)).toBeGreaterThan(2);
  });

  it("sem contas e com baixas fora da soma também sai", async () => {
    const pdf = await gerarContasPdf(relatorio([], { tela: "pagas", quadro: { titulo: "Pago por mês", coluna: "Mês", series: ["Pago"], linhas: [] }, foraDaSoma: [{ tipo: "Cancelamento", quantidade: 1, valor: 1 }] }), metaExemplo);
    expect(paginas(pdf)).toBe(1);
  });
});

describe("descreverFiltrosContas", () => {
  const op = {
    empresas: [{ id: "e1", nome: "Aurora" }],
    obras: [{ id: "o1", codigo: "OB-1", nome: "Obra 1", empresaId: "e1", empresaNome: "Aurora" } as RelatorioContas["opcoes"]["obras"][number]],
    unidades: [{ codigo: "101/1", nome: "Torre A" }],
    etapas: [{ id: "et", codigo: "02", nome: "Fundação" }],
  };
  it("nomes no lugar de ids, e só o que o usuário enxerga", () => {
    expect(descreverFiltrosContas({ obra: "o1", unidade: "101/1", etapa: "et", q: "cimento" }, op).map((f) => f.valor)).toEqual(["Aurora", "OB-1 Obra 1", "Torre A", "Fundação", "cimento"]);
    expect(descreverFiltrosContas({ etapa: "sem" }, op).at(-1)).toEqual({ rotulo: "Etapa", valor: "Sem etapa" });
    expect(descreverFiltrosContas({ empresa: "x", obra: "y" }, op).map((f) => f.valor)).toEqual(["(não disponível)", "(não disponível)"]);
    expect(descreverFiltrosContas({ fornecedor: ["(não informado)", "Aço"], referente: ["Cimento"] }, op).slice(-2)).toEqual([
      { rotulo: "Fornecedor", valor: "Não informado e Aço" },
      { rotulo: "Referente a", valor: "Cimento" },
    ]);
  });
});
