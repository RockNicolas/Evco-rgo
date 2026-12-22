import { describe, expect, it } from "vitest";
import { type LinhaEtapa, acimaDoOrcado, comprometido, custoNoFim, porNatureza, saldo, somar } from "./calculos";

const etapa = (codigo: string | null, orcado: number, pago: number, aPagar: number, natureza: LinhaEtapa["natureza"] = "direto"): LinhaEtapa => ({
  etapaId: codigo,
  codigo,
  nome: codigo ?? "Sem etapa",
  natureza,
  orcado,
  pago,
  aPagar,
  previsao: 0,
});

describe("somas", () => {
  it("comprometido é pago + a pagar; saldo fica negativo quando passa do orçado", () => {
    const e = etapa("1", 100, 70, 50);
    expect(comprometido(e)).toBe(120);
    expect(saldo(e)).toBe(-20);
    expect(somar([e, etapa("2", 10, 1, 2)])).toEqual({ orcado: 110, pago: 71, aPagar: 52, previsao: 0 });
  });
});

describe("custoNoFim", () => {
  it("em cada etapa vale o maior entre orçado e comprometido", () => {
    expect(custoNoFim([etapa("1", 100, 90, 30), etapa("2", 200, 10, 0)])).toBe(120 + 200);
  });
  it("custo sem etapa consome primeiro o que ainda não foi comprometido", () => {
    // Sobram 190 na etapa 2: os 150 sem etapa cabem ali.
    expect(custoNoFim([etapa("1", 100, 90, 30), etapa("2", 200, 10, 0), etapa(null, 0, 150, 0)])).toBe(320);
    // Com 240, passam 50.
    expect(custoNoFim([etapa("1", 100, 90, 30), etapa("2", 200, 10, 0), etapa(null, 0, 240, 0)])).toBe(370);
  });
  it("sem orçamento, é o que já foi assumido", () => {
    expect(custoNoFim([etapa(null, 0, 40, 60)])).toBe(100);
    expect(custoNoFim([])).toBe(0);
  });
});

describe("porNatureza", () => {
  it("ordem fixa, etapas pela EDT (2 antes de 10) e sem etapa no fim", () => {
    const g = porNatureza([etapa("10", 1, 0, 0), etapa(null, 0, 5, 0), etapa("2", 1, 0, 0), etapa("90", 1, 0, 0, "despesa")]);
    expect(g.map((x) => [x.natureza, x.etapas.map((e) => e.codigo)])).toEqual([
      ["direto", ["2", "10", null]],
      ["despesa", ["90"]],
    ]);
    expect(g[0]!.soma).toEqual({ orcado: 2, pago: 5, aPagar: 0, previsao: 0 });
  });
});

describe("acimaDoOrcado", () => {
  it("só etapas com orçado, da que mais passou para a que menos passou", () => {
    const r = acimaDoOrcado([etapa("1", 100, 110, 0), etapa("2", 100, 100, 50), etapa("3", 100, 100, 0), etapa(null, 0, 900, 0), etapa("4", 0, 10, 0)]);
    expect(r.map((e) => [e.codigo, e.excesso])).toEqual([["2", 50], ["1", 10]]);
  });
});
