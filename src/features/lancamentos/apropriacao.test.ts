import { describe, expect, it } from "vitest";
import { apropriar } from "./apropriacao";

const parte = (itemCodigo: string, percentual: number, unidadeCodigo = "101/1") => ({ unidadeCodigo, unidadeNome: "Torre A", itemCodigo, itemNome: null, percentual });

describe("apropriar", () => {
  it("divide o valor pelos percentuais sem perder centavo", () => {
    const fatias = apropriar(10_001, [parte("a", 33.33), parte("b", 33.33), parte("c", 33.34)]);
    expect(fatias.reduce((s, f) => s + f.valorCentavos, 0)).toBe(10_001);
    expect(fatias.map((f) => f.percentualBps)).toEqual([3333, 3333, 3334]);
  });

  it("parcela dividida com outra obra: as fatias desta somam o valor do lançamento, e o percentual continua o da parcela", () => {
    // A parcela é 60% desta obra (45 + 15) e 40% de outra; o lançamento já vale só os 60%.
    const fatias = apropriar(60_000, [parte("a", 45), parte("b", 15)]);
    expect(fatias.map((f) => [f.itemCodigo, f.valorCentavos, f.percentualBps])).toEqual([["a", 45_000, 4500], ["b", 15_000, 1500]]);
  });

  it("junta fatias repetidas da mesma unidade e item; unidades diferentes ficam separadas", () => {
    const fatias = apropriar(1_000, [parte("a", 20), parte("a", 30), parte("a", 50, "101/2")]);
    expect(fatias.map((f) => [f.unidadeCodigo, f.percentualBps, f.valorCentavos])).toEqual([["101/1", 5000, 500], ["101/2", 5000, 500]]);
  });

  it("sem apropriação não há fatias; percentual zerado divide por igual", () => {
    expect(apropriar(1_000, [])).toEqual([]);
    expect(apropriar(1_000, [parte("a", 0), parte("b", 0)]).map((f) => f.valorCentavos)).toEqual([500, 500]);
  });
});
