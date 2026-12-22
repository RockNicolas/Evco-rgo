import { describe, expect, it } from "vitest";
import { type ItemPlanejado, etapasNoPrazo } from "./calculos";

const item = (codigo: string, valor: number, planejadoBps: number | null, medidoBps: number | null, extra: Partial<ItemPlanejado> = {}): ItemPlanejado => ({
  unidade: "1",
  codigo,
  descricao: null,
  agrupador: false,
  valor,
  planejadoBps,
  medidoBps,
  ...extra,
});
const grupo = (codigo: string, descricao: string, unidade = "1") => item(codigo, 0, null, null, { agrupador: true, descricao, unidade });

describe("etapasNoPrazo", () => {
  it("pesa cada item pelo orçado e junta a mesma etapa de unidades diferentes", () => {
    const etapas = etapasNoPrazo([
      grupo("02", "Estrutura"),
      grupo("01", "Fundação"),
      grupo("05", "Fundação", "2"),
      item("01.001", 300, 10000, 10000),
      item("02.001", 100, 5000, null),
      item("05.001", 100, 6000, 2000, { unidade: "2" }),
      item("02.002", 100, null, 10000), // sem planejamento: fora da média
    ]);
    expect(etapas).toEqual([
      { codigo: "1", nome: "Fundação", previsto: 9000, executado: 8000 },
      { codigo: "2", nome: "Estrutura", previsto: 5000, executado: 0 },
    ]);
  });

  it("sem nenhuma medição, o executado fica sem informação em vez de zero", () => {
    expect(etapasNoPrazo([item("01.001", 100, 5000, null)])).toEqual([{ codigo: "1", nome: "Etapa 1", previsto: 5000, executado: null }]);
  });
});
