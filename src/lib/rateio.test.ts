import { describe, expect, it } from "vitest";
import { ratear } from "./rateio";

describe("ratear", () => {
  it("a soma das partes é sempre exatamente o total (maior resto)", () => {
    expect(ratear(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(ratear(1, [1, 1])).toEqual([1, 0]);
    expect(ratear(1000, [60, 40])).toEqual([600, 400]);
    expect(ratear(0, [1, 2])).toEqual([0, 0]);
  });

  it("propriedade: para totais e pesos aleatórios a soma bate e nada fica negativo", () => {
    let semente = 12345;
    const aleatorio = () => ((semente = (semente * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let i = 0; i < 500; i++) {
      const total = Math.floor(aleatorio() * 10_000_000);
      const pesos = Array.from({ length: 1 + Math.floor(aleatorio() * 6) }, () => Math.round(aleatorio() * 10000) / 100);
      const partes = ratear(total, pesos);
      expect(partes.reduce((a, b) => a + b, 0)).toBe(total);
      expect(partes.every((p) => p >= 0)).toBe(true);
    }
  });

  it("valores negativos mantêm o sinal e a soma", () => {
    const partes = ratear(-100, [1, 1, 1]);
    expect(partes.reduce((a, b) => a + b, 0)).toBe(-100);
    expect(partes.every((p) => p <= 0)).toBe(true);
  });

  it("pesos zerados dividem por igual; lista vazia dá lista vazia", () => {
    expect(ratear(10, [0, 0])).toEqual([5, 5]);
    expect(ratear(10, [])).toEqual([]);
  });

  it("peso zero em meio a outros recebe zero", () => {
    expect(ratear(100, [0, 50, 50])).toEqual([0, 50, 50]);
  });
});
