import { describe, expect, it } from "vitest";
import { naturezaDaCategoria, naturezaPorNome } from "./natureza";

describe("naturezaPorNome", () => {
  it.each([
    ["Administração local", "indireto"],
    ["Administração da obra", "indireto"],
    ["Canteiro de obras", "indireto"],
    ["Despesas indiretas da obra", "indireto"],
    ["Mobilização e desmobilização", "indireto"],
    ["Despesas administrativas", "despesa"],
    ["Impostos sobre faturamento", "despesa"],
    ["Taxas e licenças", "despesa"],
    ["Seguros", "despesa"],
    ["Corretagem", "despesa"],
  ])("%s → %s", (nome, esperado) => {
    expect(naturezaPorNome(nome)).toBe(esperado);
  });

  it("nomes de serviço não são confundidos", () => {
    for (const nome of ["Fundação", "Estrutura", "Área comercial", "Segurança contra incêndio", "Instalações", "Impermeabilização", "Reboco externo"]) {
      expect(naturezaPorNome(nome), nome).toBeNull();
    }
  });
});

describe("naturezaDaCategoria", () => {
  it("o nome vale mais que o grupo; sem pista, só a mão de obra indireta é indireta", () => {
    expect(naturezaDaCategoria("Pintura", "outros")).toBe("direto");
    expect(naturezaDaCategoria("Folha do escritório da obra", "mao_obra_indireta")).toBe("indireto");
    expect(naturezaDaCategoria("Seguro da obra", "servicos")).toBe("despesa");
    expect(naturezaDaCategoria("Impostos", "receita")).toBe("direto"); // receita não tem natureza de custo
  });
});
