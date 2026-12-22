import { describe, expect, it } from "vitest";
import { conferirAntesDeFechar, escolherMes, mesPerto, mesesDoRgo } from "./meses";

const HOJE = "2026-12-22";
const desde = (inicio: string | null) => ({ inicio, fim: null });

describe("mesesDoRgo", () => {
  it("nada fechado: o último mês que terminou e o que está em andamento", () => {
    expect(mesesDoRgo([], desde("2025-03"), HOJE)).toEqual({ meses: ["2026-11", "2026-12"], aFechar: "2026-11" });
  });
  it("depois do último fechado vem todo mês até o atual, sem pular nenhum", () => {
    expect(mesesDoRgo(["2026-08", "2026-09"], desde("2025-03"), HOJE)).toEqual({ meses: ["2026-08", "2026-09", "2026-10", "2026-11", "2026-12"], aFechar: "2026-10" });
  });
  it("em dia: o mês em andamento ainda não pode ser fechado", () => {
    expect(mesesDoRgo(["2026-10", "2026-11"], desde("2025-03"), HOJE)).toEqual({ meses: ["2026-10", "2026-11", "2026-12"], aFechar: null });
  });
  it("no primeiro dia do mês seguinte, dezembro já pode", () => {
    expect(mesesDoRgo(["2026-11"], desde("2025-03"), "2027-01-01")).toEqual({ meses: ["2026-11", "2026-12", "2027-01"], aFechar: "2026-12" });
  });
  it("obra que começou neste mês não tem mês anterior para fechar", () => {
    expect(mesesDoRgo([], desde("2026-12"), HOJE)).toEqual({ meses: ["2026-12"], aFechar: null });
    expect(mesesDoRgo([], desde(null), HOJE)).toEqual({ meses: ["2026-12"], aFechar: null });
  });
  it("obra concluída: vai só até o último mês com movimento, em vez de abrir um RGO por mês para sempre", () => {
    const vida = { inicio: "2025-03", fim: "2026-02" };
    expect(mesesDoRgo([], vida, HOJE)).toEqual({ meses: ["2026-02"], aFechar: "2026-02" });
    expect(mesesDoRgo(["2026-01"], vida, HOJE)).toEqual({ meses: ["2026-01", "2026-02"], aFechar: "2026-02" });
    expect(mesesDoRgo(["2026-01", "2026-02"], vida, HOJE)).toEqual({ meses: ["2026-01", "2026-02"], aFechar: null });
    expect(mesesDoRgo(["2026-04"], vida, HOJE)).toEqual({ meses: ["2026-04"], aFechar: null }); // fechado antes de a obra ser concluída
    expect(mesesDoRgo(["2026-10", "2026-11"], { inicio: "2025-03", fim: "2026-12" }, HOJE)).toEqual({ meses: ["2026-10", "2026-11", "2026-12"], aFechar: null });
  });
  it("obra que ainda não começou não tem RGO", () => {
    expect(mesesDoRgo([], desde("2027-02"), HOJE)).toEqual({ meses: [], aFechar: null });
  });
});

describe("escolherMes", () => {
  const meses = ["2025-11", "2025-12", "2026-01", "2026-02", "2026-03"];
  const fechados = ["2025-11", "2025-12", "2026-01"];
  it("abre no último fechado", () => expect(escolherMes(meses, fechados, {})).toBe("2026-01"));
  it("respeita o mês da URL, aberto ou fechado", () => {
    expect(escolherMes(meses, fechados, { mes: "2026-03" })).toBe("2026-03");
    expect(escolherMes(meses, fechados, { mes: "2025-11", ano: "2026" })).toBe("2025-11");
  });
  it("mês ou ano que a obra não tem é ignorado", () => {
    expect(escolherMes(meses, fechados, { mes: "2020-01" })).toBe("2026-01");
    expect(escolherMes(meses, fechados, { ano: "2020" })).toBe("2026-01");
  });
  it("trocar de ano abre o último fechado dele", () => expect(escolherMes(meses, fechados, { ano: "2025" })).toBe("2025-12"));
  it("sem nenhum fechado, abre no que está para fechar", () => expect(escolherMes(["2026-11", "2026-12"], [], {})).toBe("2026-11"));
  it("obra que não começou não tem mês", () => expect(escolherMes([], [], { mes: "2026-11" })).toBeNull());
});

it("mesPerto só diz o ano quando ele muda", () => {
  expect(mesPerto("2026-10", "2026-11")).toBe("outubro");
  expect(mesPerto("2025-12", "2026-01")).toBe("dezembro de 2025");
});

describe("conferirAntesDeFechar", () => {
  const mes = "2026-11";
  const conferir = (e: Partial<Parameters<typeof conferirAntesDeFechar>[0]>) => conferirAntesDeFechar({ mes, ultimaMedicao: mes, erpLidoEm: null, sincronizando: false, ...e });
  it("tudo em dia não gera aviso", () => {
    expect(conferir({ erpLidoEm: new Date("2026-12-04T10:00:00Z") })).toEqual([]);
    expect(conferir({ ultimaMedicao: "2026-12" })).toEqual([]);
  });
  it("ERP lido antes do mês acabar, na data de Brasília", () => {
    // 1h da manhã de 1º de dezembro em Londres ainda é 30 de novembro aqui.
    expect(conferir({ erpLidoEm: new Date("2026-12-01T01:00:00Z") })).toEqual([
      "O Sienge foi lido pela última vez em 30/11/2026, antes de novembro de 2026 terminar. Sincronize antes de fechar.",
    ]);
  });
  it("medição que falta", () => {
    expect(conferir({ ultimaMedicao: "2026-10" })).toEqual(["A medição de novembro de 2026 ainda não chegou. O RGO vai mostrar a de outubro de 2026."]);
    expect(conferir({ ultimaMedicao: null })).toEqual(["A obra ainda não tem medição do que foi executado."]);
  });
  it("sincronização no meio do caminho", () => {
    expect(conferir({ sincronizando: true })).toEqual(["Há uma sincronização em andamento. Espere ela terminar antes de fechar."]);
  });
});
