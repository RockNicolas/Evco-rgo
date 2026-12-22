import { describe, expect, it } from "vitest";
import { combinarAvanco, mesesDoAvanco, serieDeAvanco } from "./avanco";

describe("mesesDoAvanco", () => {
  const op = { historica: false, mesesAvanco: 3, conheceAnterior: true };

  it("no dia a dia lê só o mês corrente", () => {
    expect(mesesDoAvanco("2026-05-20", op)).toEqual(["2026-05"]);
  });

  it("até o dia 10 lê também o mês anterior (a medição dele ainda pode mudar)", () => {
    expect(mesesDoAvanco("2026-05-10", op)).toEqual(["2026-04", "2026-05"]);
    expect(mesesDoAvanco("2026-05-11", op)).toEqual(["2026-05"]);
    expect(mesesDoAvanco("2026-01-05", op)).toEqual(["2025-12", "2026-01"]);
  });

  it("sem conhecer o mês anterior, busca-o para poder calcular o avanço do mês", () => {
    expect(mesesDoAvanco("2026-05-20", { ...op, conheceAnterior: false })).toEqual(["2026-04", "2026-05"]);
  });

  it("a carga histórica lê todos os meses configurados", () => {
    expect(mesesDoAvanco("2026-05-20", { ...op, historica: true })).toEqual(["2026-02", "2026-03", "2026-04", "2026-05"]);
  });
});

describe("combinarAvanco", () => {
  const leitura = (obraOrigemId: string, competencia: string, orcado: number, planejado: number, realizado: number) => ({
    obraOrigemId, competencia, orcadoCentavos: orcado, planejadoCentavos: planejado, realizadoCentavos: realizado,
  });

  it("uma obra do ERP: percentual sobre o orçamento", () => {
    expect(combinarAvanco([leitura("101", "2026-03-01", 4000, 3500, 2800)])).toEqual([{ competencia: "2026-03-01", planejadoBps: 8750, realizadoBps: 7000 }]);
  });

  it("duas obras do ERP na mesma obra do EVCO: pesa pelo valor, não pela média", () => {
    // 1000 com 100% e 9000 com 0% → 10% (e não 50%)
    const r = combinarAvanco([leitura("101", "2026-03-01", 1000, 1000, 1000), leitura("102", "2026-03-01", 9000, 0, 0)]);
    expect(r).toEqual([{ competencia: "2026-03-01", planejadoBps: 1000, realizadoBps: 1000 }]);
  });

  it("mês em que falta a leitura de uma delas fica de fora", () => {
    const r = combinarAvanco([leitura("101", "2026-02-01", 1000, 500, 500), leitura("101", "2026-03-01", 1000, 600, 600), leitura("102", "2026-03-01", 1000, 0, 0)]);
    expect(r).toEqual([{ competencia: "2026-03-01", planejadoBps: 3000, realizadoBps: 3000 }]);
  });
});

describe("serieDeAvanco", () => {
  const acumulados = [
    { competencia: "2026-02-01", planejadoBps: 2000, realizadoBps: 1500 },
    { competencia: "2026-01-01", planejadoBps: 1000, realizadoBps: 1000 },
  ];
  const linhas = (serie: ReturnType<typeof serieDeAvanco>, tipo: string) => serie.filter((s) => s.tipo === tipo).map((s) => [s.competencia, s.pctMesBps, s.pctAcumBps]);

  it("com o acumulado anterior conhecido, devolve todos os meses", () => {
    const serie = serieDeAvanco("o1", acumulados, { planejadoBps: 800, realizadoBps: 900 });
    expect(linhas(serie, "realizado")).toEqual([["2026-01-01", 100, 1000], ["2026-02-01", 500, 1500]]);
    expect(linhas(serie, "planejado")).toEqual([["2026-01-01", 200, 1000], ["2026-02-01", 1000, 2000]]);
    // Planejado do ERP é a versão 1; a 0 é a linha de base da planilha.
    expect(serie.every((s) => s.versao === (s.tipo === "planejado" ? 1 : 0))).toBe(true);
  });

  it("sem o anterior, o primeiro mês é só referência", () => {
    expect(linhas(serieDeAvanco("o1", acumulados), "realizado")).toEqual([["2026-02-01", 500, 1500]]);
  });

  it("um mês só e sem anterior: mostra o acumulado", () => {
    expect(linhas(serieDeAvanco("o1", [acumulados[0]!]), "realizado")).toEqual([["2026-02-01", 1500, 1500]]);
  });

  it("nunca produz 'no mês' negativo (ajuste para baixo no ERP)", () => {
    const serie = serieDeAvanco("o1", [{ competencia: "2026-02-01", planejadoBps: 3000, realizadoBps: 2500 }], { planejadoBps: 3000, realizadoBps: 3000 });
    expect(serie.every((s) => s.pctMesBps >= 0)).toBe(true);
  });
});
