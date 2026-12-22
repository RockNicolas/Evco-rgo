import { describe, expect, it } from "vitest";
import { comParams, paramsDaUrl, umValorPorParam } from "./url";

describe("comParams", () => {
  it("só o que tem valor, codificado", () => {
    expect(comParams("/orcamento", { obra: "x", unidade: undefined, item: "i:101/1:2.1", pagina: 2, q: "" })).toBe("/orcamento?obra=x&item=i%3A101%2F1%3A2.1&pagina=2");
    expect(comParams("/orcamento", { obra: undefined })).toBe("/orcamento");
    expect(comParams("/contas-pagas", { fornecedor: null, referente: ["Estacas"] })).toBe("/contas-pagas?referente=Estacas");
  });
  it("lista repete o parâmetro", () => {
    expect(comParams("/contas", { fornecedor: ["A & B", "Aço"], referente: [] })).toBe("/contas?fornecedor=A+%26+B&fornecedor=A%C3%A7o");
  });
});

describe("umValorPorParam", () => {
  it("fica com o primeiro de um parâmetro repetido", () => {
    expect(umValorPorParam({ a: ["1", "2"], b: "3", c: undefined })).toEqual({ a: "1", b: "3", c: undefined });
  });
  it("mantém as listas e tira o caractere que o banco recusa", () => {
    expect(umValorPorParam({ nome: ["A", "B\0"], um: "C", q: "x\0y" }, ["nome", "um"])).toEqual({ nome: ["A", "B"], um: ["C"], q: "xy" });
  });
});

it("comParams e paramsDaUrl vão e voltam, com acento, espaço dobrado e símbolo", () => {
  const nomes = ["Construção & Cia. Ltda", "JOSÉ  DA SILVA ", "100% + 1"];
  expect(paramsDaUrl(`http://x${comParams("/api", { fornecedor: nomes, formato: "pdf" })}`)).toEqual({ fornecedor: nomes, formato: ["pdf"] });
});
