import { describe, expect, it } from "vitest";
import { comParams, umValorPorParam } from "./url";

describe("comParams", () => {
  it("só o que tem valor, codificado", () => {
    expect(comParams("/orcamento", { obra: "x", unidade: undefined, item: "i:101/1:2.1", pagina: 2, q: "" })).toBe("/orcamento?obra=x&item=i%3A101%2F1%3A2.1&pagina=2");
    expect(comParams("/orcamento", { obra: undefined })).toBe("/orcamento");
  });
});

it("umValorPorParam fica com o primeiro de um parâmetro repetido", () => {
  expect(umValorPorParam({ a: ["1", "2"], b: "3", c: undefined })).toEqual({ a: "1", b: "3", c: undefined });
});
