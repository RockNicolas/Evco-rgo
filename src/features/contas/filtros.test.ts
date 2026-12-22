import { describe, expect, it } from "vitest";
import { faixaDe } from "@/features/dashboards/faixas";
import { diasEntre } from "@/features/dashboards/periodo";
import { explicarBaixa } from "./baixas";
import { PRAZOS, filtrosAPagarSchema, filtrosDaListaAPagar, filtrosDaListaPagas, intervaloDoPrazo, mesesDoGrafico, paramsAPagar, paramsPagas, resolverPagas } from "./filtros";

const HOJE = "2026-12-21";
const OBRA = "6f0b3f6e-2f55-4a51-9d0e-0c7b0c8c5b11";

describe("filtros da URL", () => {
  it("lixo é descartado e o padrão são as vencidas e os próximos 30 dias", () => {
    expect(filtrosAPagarSchema.parse({ obra: "x", etapa: "y", tipo: "z", prazo: "nunca", pagina: "-3", q: "  " })).toEqual({ prazo: "proximos", pagina: 1 });
  });
  it("unidade e etapa só valem com uma obra escolhida", () => {
    expect(filtrosAPagarSchema.parse({ unidade: "101/1", etapa: "sem" })).toEqual({ prazo: "proximos", pagina: 1 });
    expect(filtrosAPagarSchema.parse({ obra: OBRA, unidade: "101/1", etapa: "sem" })).toMatchObject({ obra: OBRA, unidade: "101/1", etapa: "sem" });
  });
  it("contas pagas começa no mês de hoje", () => {
    expect(resolverPagas({}, HOJE).mes).toBe("2026-12");
    expect(resolverPagas({ mes: "2026-13" }, HOJE).mes).toBe("2026-12");
    expect(resolverPagas({ mes: "2025-07" }, HOJE).mes).toBe("2025-07");
  });
  it("nomes repetidos na URL viram a lista, sem vazio nem repetição", () => {
    expect(filtrosAPagarSchema.parse({ fornecedor: ["Aço", "Aço", " ", "Cimento"], referente: "Estacas", ordem: "lado" })).toMatchObject({
      fornecedor: ["Aço", "Cimento"],
      referente: ["Estacas"],
      ordem: undefined,
    });
    expect(filtrosAPagarSchema.parse({ prazo: "2026-12-20..2026-12-01" }).prazo).toEqual({ de: "2026-12-01", ate: "2026-12-20" });
    expect(filtrosAPagarSchema.parse({ prazo: "ontem..hoje" }).prazo).toBe("proximos");
  });
  it("datas escolhidas no alto da coluna voltam para a URL e para o aviso da lista", () => {
    const pagar = filtrosAPagarSchema.parse({ prazo: "2026-12-01..2026-12-15", referente: ["Estacas"] });
    expect(paramsAPagar(pagar)).toMatchObject({ prazo: "2026-12-01..2026-12-15", referente: ["Estacas"] });
    expect(filtrosDaListaAPagar(pagar).map((f) => [f.coluna, f.escolha, f.sem])).toEqual([
      ["Vencimento", "de 01/12/2026 a 15/12/2026", { prazo: null }],
      ["Referente a", "Estacas", { referente: null }],
    ]);
    const pagas = resolverPagas({ mes: "..", fornecedor: ["(não informado)"] }, HOJE);
    expect(pagas.periodo).toEqual({});
    expect(paramsPagas(pagas, HOJE).mes).toBe("..");
    expect(filtrosDaListaPagas(pagas, HOJE).map((f) => f.escolha)).toEqual(["Não informado"]);
    const noMes = resolverPagas({ mes: "2026-12-01..2026-12-10", fornecedor: "Instaladora" }, HOJE);
    expect(filtrosDaListaPagas(noMes, HOJE).map((f) => f.sem)).toEqual([{ mes: null }, { fornecedor: null }]);
  });
});

describe("intervaloDoPrazo", () => {
  it("cada intervalo cobre exatamente os dias da sua faixa", () => {
    for (const prazo of PRAZOS) {
      if (prazo === "todas" || prazo === "proximos") continue;
      const { de, ate } = intervaloDoPrazo(prazo, HOJE);
      if (de) expect(faixaDe(diasEntre(HOJE, de)), `${prazo} começa em ${de}`).toBe(prazo);
      if (ate) expect(faixaDe(diasEntre(HOJE, ate)), `${prazo} termina em ${ate}`).toBe(prazo);
      if (de) expect(faixaDe(diasEntre(HOJE, de) - 1)).not.toBe(prazo);
      if (ate) expect(faixaDe(diasEntre(HOJE, ate) + 1)).not.toBe(prazo);
    }
    expect(intervaloDoPrazo("vencidas", HOJE)).toEqual({ ate: "2026-12-20" });
    expect(intervaloDoPrazo("ate30", HOJE)).toEqual({ de: "2026-12-21", ate: "2027-01-20" });
    expect(intervaloDoPrazo("mais120", HOJE)).toEqual({ de: "2027-04-21" });
    expect(intervaloDoPrazo("proximos", HOJE)).toEqual({ ate: "2027-01-20" });
    expect(intervaloDoPrazo("todas", HOJE)).toEqual({});
  });
});

describe("mesesDoGrafico", () => {
  it("12 meses até o atual; o escolhido sempre aparece", () => {
    expect(mesesDoGrafico("2026-12", HOJE)).toHaveLength(12);
    expect(mesesDoGrafico("2026-03", HOJE).at(-1)).toBe("2026-12");
    for (const mes of ["2024-02", "2027-03"]) {
      const lista = mesesDoGrafico(mes, HOJE);
      expect(lista).toHaveLength(12);
      expect(lista).toContain(mes);
    }
  });
});

it("explica por que a baixa não é pagamento", () => {
  expect(explicarBaixa("Substituição")).toMatch(/previsão/);
  expect(explicarBaixa("Cancelamento")).toMatch(/cancelado/);
  expect(explicarBaixa("Abatimento de Adiantamento")).toMatch(/já contou/);
  expect(explicarBaixa("Permuta")).toMatch(/sem sair dinheiro/);
});
