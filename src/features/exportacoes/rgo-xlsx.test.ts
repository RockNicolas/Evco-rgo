import ExcelJS from "exceljs";
import { expect, it } from "vitest";
import type { RgoDoMes } from "@/features/rgo/queries";
import { rgoExemplo } from "@/test/rgo-exemplo";
import type { MetaRelatorio } from "./meta";
import { gerarRgoXlsx } from "./rgo-xlsx";

const meta: MetaRelatorio = { titulo: "RGO de novembro de 2026", geradoEm: new Date("2026-12-22T15:30:00Z"), usuario: "Ana Admin", filtros: [{ rotulo: "Obra", valor: "Edifício Horizonte (OB-1)" }, { rotulo: "Empresa", valor: "Construtora Exemplo" }] };

async function abrir(r: RgoDoMes) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await gerarRgoXlsx(r, "2026-12-22", meta)) as unknown as ExcelJS.Buffer);
  const linhas = (aba: string) => {
    const lidas: ExcelJS.CellValue[][] = [];
    wb.getWorksheet(aba)!.eachRow((l) => lidas.push((l.values as ExcelJS.CellValue[]).slice(1)));
    return lidas;
  };
  return { wb, linhas, linha: (aba: string, inicio: string) => linhas(aba).find((l) => l[0] === inicio) };
}

it("mês fechado: os dois quadros com os valores cheios, a diferença como fórmula e o comentário", async () => {
  const { wb, linhas, linha } = await abrir(rgoExemplo());
  expect(wb.worksheets.map((w) => w.name)).toEqual(["RGO", "Por etapa", "Apropriação e suprimentos", "Por tipo de insumo", "A pagar por prazo"]);
  expect(linhas("RGO").slice(0, 5).map((l) => l[0])).toEqual([
    "RGO de novembro de 2026",
    "Edifício Horizonte (OB-1), Construtora Exemplo",
    "Fechado em 04/12/2026 por Marina Alves. Sienge lido em 04/12/2026, 7h40.",
    "Gerado em 22/12/2026 12:30 por Ana Admin",
    "Início 01/03/2026, término previsto 31/12/2027.",
  ]);
  expect(linha("RGO", "Retrato da obra")).toEqual(["Retrato da obra", "Valor", "Observação"]);
  expect(linha("RGO", "Receita contratada")!.slice(0, 2).map((c) => String(c).replace(/\s/g, " "))).toEqual(["Receita contratada", "R$ 6.000.000,00"]);
  expect(linha("RGO", "Gestão técnica")).toEqual(["Gestão técnica", "Outubro", "Novembro", "No mês", "Observação"]);
  expect(linha("RGO", "Executado")).toEqual(["Executado", 0.44, 0.48, { formula: "(C14-B14)*100", result: 4 }]);
  expect(linha("RGO", "Comprometido")).toEqual(["Comprometido", 1_900_000, 2_750_000, { formula: "C17-B17", result: 850_000 }]);
  expect(linha("RGO", "Pago do orçado")).toEqual(["Pago do orçado", 0.2, 0.3, { formula: "(C19-B19)*100", result: 10 }]);
  expect(linha("RGO", "Contas a pagar")!.slice(1, 3)).toEqual([0, 550_000]);
  expect(String(linha("RGO", "Contas a pagar")![4]).replace(/\s/g, " ")).toBe("R$ 250.000,00 sem nota");
  expect(linha("RGO", "Saldo em caixa")).toEqual(["Saldo em caixa", 500_000, 400_000, { formula: "C28-B28", result: -100_000 }]);
  expect(linha("Apropriação e suprimentos", "Entra no comprometido")!.slice(0, 2)).toEqual(["Entra no comprometido", 700_000]);
  expect(linhas("RGO").flat()).toContain("A estrutura chegou ao sétimo pavimento.\nA chuva parou a concretagem por seis dias.");
});

it("as outras abas abrem as somas do quadro, e os totais batem com ele", async () => {
  const { linhas } = await abrir(rgoExemplo());
  const total = (aba: string) => linhas(aba).at(-1)!.map((c) => (c && typeof c === "object" && "result" in c ? c.result : c));
  expect(total("Por etapa").slice(2)).toEqual(["Total", 5_000_000, 1_500_000, 300_000, 250_000, 700_000, 2_750_000, 2_250_000, 0.55]);
  expect(total("Por tipo de insumo")).toEqual(["Total", 1_500_000, 300_000, 250_000, 700_000, 2_750_000]);
  expect(total("A pagar por prazo")).toEqual(["Total", 300_000, 250_000, 550_000]);
  expect(linhas("A pagar por prazo").find((l) => l[0] === "Sem data de vencimento")).toEqual(["Sem data de vencimento", 0, 50_000, 50_000]);
});

it("primeiro mês da obra: só a coluna do mês; sem medição, a célula fica vazia e a observação diz", async () => {
  const r = rgoExemplo({ anterior: null, fechamento: null });
  const { linhas, linha } = await abrir({ ...r, foto: { ...r.foto, fisico: null } });
  expect(linha("RGO", "Gestão financeira")).toEqual(["Gestão financeira", "Novembro", "Observação"]);
  expect(linha("RGO", "Contas pagas")).toEqual(["Contas pagas", 1_500_000]);
  expect(linha("RGO", "Executado")).toEqual(["Executado", undefined, "sem medição"]);
  expect(linhas("RGO").flat()).not.toContain("Comentário da obra");
});

it("obra sem nada lançado: gera o arquivo, sem somas inventadas", async () => {
  const r = rgoExemplo();
  const vazia = { ...r.foto, etapas: [], insumos: [], fisico: null, prazos: { faixas: r.foto.prazos.faixas.map((f) => ({ ...f, comNota: 0, previsao: 0 })), semVencimento: 0 }, caixa: { recebido: 0, aportes: 0, adiantamentos: 0, devolucao: 0, temEntrada: false } };
  const { linhas, linha } = await abrir({ ...r, foto: vazia, anterior: null });
  expect(linha("RGO", "Saldo em caixa")).toEqual(["Saldo em caixa", undefined, "sem receita"]);
  expect(linhas("Por etapa")).toHaveLength(1);
});
