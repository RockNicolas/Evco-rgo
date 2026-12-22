import { describe, expect, it } from "vitest";
import { legendaDoOrcado, partesDaBarra, textoDoComprometido } from "./barra-do-orcado";

const s = (orcado: number, pago: number, aPagar: number, previsao = 0, pedidos = 0) => ({ orcado, pago, aPagar, previsao, pedidos });

describe("partesDaBarra", () => {
  it("separa pago, com nota, previsão e comprado dentro do orçado", () => {
    expect(partesDaBarra(s(100, 40, 30, 10, 25))).toEqual({ pago: 40, comNota: 20, previsao: 10, pedidos: 25, excesso: 0 });
  });
  it("o que passa do orçado sai das últimas partes e vira excesso; a soma continua a do comprometido", () => {
    expect(partesDaBarra(s(100, 90, 30, 25))).toEqual({ pago: 90, comNota: 5, previsao: 5, pedidos: 0, excesso: 20 });
    expect(partesDaBarra(s(100, 60, 20, 0, 50))).toEqual({ pago: 60, comNota: 20, previsao: 0, pedidos: 20, excesso: 30 });
    expect(partesDaBarra(s(100, 130, 0))).toEqual({ pago: 100, comNota: 0, previsao: 0, pedidos: 0, excesso: 30 });
  });
  it("sem orçado, tudo é excesso; estorno não tem comprimento", () => {
    expect(partesDaBarra(s(0, 10, 5))).toEqual({ pago: 0, comNota: 0, previsao: 0, pedidos: 0, excesso: 15 });
    expect(partesDaBarra(s(100, -20, 30))).toEqual({ pago: 0, comNota: 30, previsao: 0, pedidos: 0, excesso: 0 });
  });
});

it("logo acima de 100% mostra uma casa, para não parecer que coube", () => {
  expect([9_996, 10_000, 10_004, 10_044, 10_050, 11_355].map(textoDoComprometido)).toEqual(["100%", "100%", "100%", "100,4%", "101%", "114%"]);
});

it("a legenda só fala em pedidos e contratos quando há algum a caminho", () => {
  expect(legendaDoOrcado(s(100, 10, 10, 0, 5)).map(([cor]) => cor)).toEqual(["pago", "aPagar", "previsao", "pedidos", "aComprometer", "acima"]);
  expect(legendaDoOrcado(s(100, 10, 10)).map(([cor]) => cor)).not.toContain("pedidos");
});
