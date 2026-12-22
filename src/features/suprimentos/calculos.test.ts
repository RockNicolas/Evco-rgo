import { describe, expect, it } from "vitest";
import { type Compra, contaDaCompra, feitoBps, resumirCompras } from "./calculos";

const compra = (extra: Partial<Compra> = {}): Compra => {
  const c: Compra = {
    id: "1",
    tipo: "pedido",
    numero: "PC 1",
    fornecedor: "Concreto Forte",
    descricao: "Concreto",
    etapas: ["Estrutura"],
    data: null,
    prazo: null,
    situacao: "autorizado",
    iniciado: false,
    atrasado: false,
    valor: 1000,
    saldo: 1000,
    saldoConhecido: true,
    aLiberar: 0,
    noContrato: 0,
    previsto: 0,
    duvida: 0,
    adiantado: 0,
    falta: 0,
    entra: 0,
    ...extra,
  };
  // Sem dizer o contrário, a parte escolhida é a compra inteira.
  return { ...c, falta: extra.falta ?? c.saldo, entra: extra.entra ?? c.saldo - c.noContrato - c.previsto - c.adiantado };
};

describe("feitoBps", () => {
  it("entregue ou medido sobre o valor; o medido sem título também foi feito", () => {
    expect(feitoBps(compra({ valor: 1000, saldo: 750 }))).toBe(2500);
    expect(feitoBps(compra({ valor: 1000, saldo: 750, aLiberar: 250 }))).toBe(5000);
    expect(feitoBps(compra({ valor: 1000, saldo: 1000 }))).toBe(0);
  });

  it("nunca sai de 0 a 100%, e sem saldo ou sem valor não há percentual", () => {
    expect(feitoBps(compra({ valor: 1000, saldo: 1200 }))).toBe(0);
    expect(feitoBps(compra({ valor: 1000, saldo: -50 }))).toBe(10_000);
    expect(feitoBps(compra({ saldoConhecido: false }))).toBeNull();
    expect(feitoBps(compra({ valor: 0, saldo: 0 }))).toBeNull();
  });
});

describe("contaDaCompra", () => {
  it("compra inteira: o que falta menos cada motivo dá o que entra", () => {
    const c = contaDaCompra(compra({ saldo: 1000, noContrato: 100, previsto: 300, duvida: 120, adiantado: 200 }));
    expect(c).toEqual({ falta: 1000, naoAutorizado: 0, noContrato: 100, previsto: 300, duvida: 120, adiantado: 200, entra: 400 });
  });

  it("só uma etapa: cada motivo entra na proporção, sem perder centavo", () => {
    const c = contaDaCompra(compra({ saldo: 1000, noContrato: 100, previsto: 300, duvida: 150, adiantado: 200, falta: 333, entra: 133 }));
    expect(c.noContrato + c.previsto + c.adiantado + c.entra).toBe(c.falta);
    expect(c).toMatchObject({ noContrato: 33, previsto: 100, adiantado: 67, duvida: 50 });
  });

  it("sem autorização nada entra, e o motivo é esse, não a previsão", () => {
    expect(contaDaCompra(compra({ situacao: "a_autorizar", entra: 0 }))).toEqual({ falta: 1000, naoAutorizado: 1000, noContrato: 0, previsto: 0, duvida: 0, adiantado: 0, entra: 0 });
    // Já começou a chegar: um aditivo à espera de autorização não tira do comprometido o que foi contratado.
    expect(contaDaCompra(compra({ situacao: "a_autorizar", iniciado: true }))).toMatchObject({ naoAutorizado: 0, entra: 1000 });
  });
});

describe("resumirCompras", () => {
  const lista = [
    compra({ id: "1", valor: 1000, saldo: 600, previsto: 200, duvida: 200, atrasado: true }),
    compra({ id: "2", valor: 500, saldo: 500, situacao: "a_autorizar", entra: 0, fornecedor: "Aços do Vale" }),
    compra({ id: "3", tipo: "contrato", valor: 5000, saldo: 4000, aLiberar: 300, previsto: 1000, duvida: 400, fornecedor: "Alvenaria Lima" }),
    compra({ id: "4", tipo: "contrato", valor: 9000, saldo: 0, saldoConhecido: false }),
  ];

  it("soma por tipo e a conta de tudo; a compra sem saldo é contada, mas o valor dela não soma", () => {
    const r = resumirCompras(lista);
    expect(r.pedido).toEqual({ quantidade: 2, valor: 1500, falta: 1100, aLiberar: 0, atrasados: 1 });
    expect(r.contrato).toEqual({ quantidade: 2, valor: 5000, falta: 4000, aLiberar: 300, atrasados: 0 });
    expect(r.semSaldo).toBe(1);
    expect(r.conta).toEqual({ falta: 5100, naoAutorizado: 500, noContrato: 0, previsto: 1200, duvida: 600, adiantado: 0, entra: 3400 });
    const { falta, naoAutorizado, noContrato, previsto, adiantado, entra } = r.conta;
    expect(falta - naoAutorizado - noContrato - previsto - adiantado).toBe(entra);
  });

  it("diz de quais fornecedores é a dúvida, uma vez cada", () => {
    expect(resumirCompras([...lista, compra({ id: "5", previsto: 10, duvida: 10 })]).emDuvida).toEqual(["Alvenaria Lima", "Concreto Forte"]);
    expect(resumirCompras([])).toMatchObject({ emDuvida: [], semSaldo: 0, conta: { falta: 0, entra: 0 } });
  });
});
