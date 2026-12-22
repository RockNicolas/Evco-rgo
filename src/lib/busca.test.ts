import { expect, it } from "vitest";
import { buscaPorPalavras } from "./busca";

it("acha cada palavra, em qualquer ordem, sem ligar para acento e maiúscula", () => {
  const nomes = ["Locação de caminhões", "LOCACAO DE BANHEIROS", "Concreto usinado"];
  expect(nomes.filter(buscaPorPalavras("locação"))).toEqual(nomes.slice(0, 2));
  expect(nomes.filter(buscaPorPalavras("  CAMINHOES loc "))).toEqual([nomes[0]]);
  expect(nomes.filter(buscaPorPalavras("%"))).toEqual([]);
  expect(nomes.filter(buscaPorPalavras(" "))).toEqual(nomes);
});
