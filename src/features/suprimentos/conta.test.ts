import { describe, expect, it } from "vitest";
import { type Adiantamento, type CompromissoNaConta, type ModoPrevisao, type PrevisaoAberta, assumido, contarCompromissos, nomeComparavel } from "./conta";

const pedido = (id: string, saldo: number, extra: Partial<CompromissoNaConta> = {}): CompromissoNaConta => ({
  id,
  tipo: "pedido",
  integracaoId: "erp1",
  numero: `PC ${id}`,
  fornecedorOrigem: "7",
  fornecedor: "Concreto Forte Ltda",
  situacao: "autorizado",
  iniciado: false,
  saldo,
  tituloPrevisao: null,
  contrato: null,
  ...extra,
});
const contrato = (id: string, saldo: number, extra: Partial<CompromissoNaConta> = {}) => pedido(id, saldo, { tipo: "contrato", numero: `CT ${id}`, contrato: `CT/${id}`, ...extra });
const previsao = (valor: number, extra: Partial<PrevisaoAberta> = {}): PrevisaoAberta => ({
  integracaoId: "erp1",
  titulo: "900",
  documento: "PREV 900",
  modulo: "AC",
  credorOrigem: "7",
  contraparte: "Concreto Forte Ltda",
  valor,
  ...extra,
});
const adiantamento = (valor: number, extra: Partial<Adiantamento> = {}): Adiantamento => ({ integracaoId: "erp1", credorOrigem: "7", contraparte: "Concreto Forte Ltda", valor, ...extra });

const contar = (c: CompromissoNaConta[], p: PrevisaoAberta[] = [], a: Adiantamento[] = [], modo: ModoPrevisao = "descobrir") => Object.fromEntries(contarCompromissos(c, p, a, modo));
const ZERO = { previsto: 0, duvida: 0, adiantado: 0, noContrato: 0, conta: 0 };

describe("sem nada no contas a pagar", () => {
  it("o saldo inteiro entra", () => {
    expect(contar([pedido("1", 1000), contrato("2", 5000)])).toEqual({ "1": { ...ZERO, conta: 1000 }, "2": { ...ZERO, conta: 5000 } });
  });

  it("só o que foi autorizado; mas a compra que já começou continua contando (aditivo à espera de autorização)", () => {
    const r = contar([pedido("1", 1000, { situacao: "a_autorizar" }), pedido("2", 1000, { situacao: "reprovado" }), pedido("3", 1000, { situacao: "em_inclusao" }), contrato("4", 5000, { situacao: "a_autorizar", iniciado: true })]);
    expect(r).toEqual({ "1": ZERO, "2": ZERO, "3": ZERO, "4": { ...ZERO, conta: 5000 } });
    expect(assumido({ situacao: "a_autorizar", iniciado: false })).toBe(false);
  });
});

describe("pedido com título de previsão", () => {
  it("desconta o que está em aberto no título dele: a previsão já soma no contas a pagar", () => {
    expect(contar([pedido("1", 1000, { tituloPrevisao: "900" })], [previsao(1000)])).toEqual({ "1": { ...ZERO, previsto: 1000 } });
    // A nota de 300 baixou a previsão e o saldo: continua zerado.
    expect(contar([pedido("1", 700, { tituloPrevisao: "900" })], [previsao(700)])["1"]).toEqual({ ...ZERO, previsto: 700 });
    // A previsão só cobre parte do saldo.
    expect(contar([pedido("1", 1000, { tituloPrevisao: "900" })], [previsao(250), previsao(150, { documento: "PREV 900/2" })])["1"]).toEqual({ ...ZERO, previsto: 400, conta: 600 });
  });

  it("previsão maior que o saldo não fica negativa nem sobra para outro pedido do fornecedor", () => {
    expect(contar([pedido("1", 600, { tituloPrevisao: "900" }), pedido("2", 1000)], [previsao(1000)])).toEqual({ "1": { ...ZERO, previsto: 600 }, "2": { ...ZERO, conta: 1000 } });
  });

  it("título que não está no contas a pagar lido (vence depois da projeção): o saldo entra inteiro", () => {
    expect(contar([pedido("1", 1000, { tituloPrevisao: "901" })], [])["1"]).toEqual({ ...ZERO, conta: 1000 });
  });

  it("título de mesmo número em outra integração não é o do pedido", () => {
    expect(contar([pedido("1", 1000, { tituloPrevisao: "900" })], [previsao(1000, { integracaoId: "erp2", contraparte: "Outro", credorOrigem: "99" })])["1"]!.conta).toBe(1000);
  });

  it("previsão de pedido que não está mais em aberto não desconta os outros pedidos do fornecedor", () => {
    expect(contar([pedido("1", 1000)], [previsao(400, { titulo: "777" })])["1"]).toEqual({ ...ZERO, conta: 1000 });
  });

  it("pedido não autorizado não soma, e a previsão dele não sobra para o contrato do mesmo fornecedor", () => {
    const r = contar([pedido("1", 1000, { situacao: "a_autorizar", tituloPrevisao: "900" }), contrato("2", 5000)], [previsao(1000, { modulo: null })]);
    expect(r).toEqual({ "1": ZERO, "2": { ...ZERO, conta: 5000 } });
  });
});

describe("contrato", () => {
  const me = (valor: number, extra: Partial<PrevisaoAberta> = {}) => previsao(valor, { modulo: "ME", ...extra });

  it("desconta as previsões do módulo de contratos para o mesmo fornecedor, divididas pelo saldo de cada contrato", () => {
    expect(contar([contrato("1", 6000), contrato("2", 2000)], [me(4000)])).toEqual({ "1": { ...ZERO, previsto: 3000, conta: 3000 }, "2": { ...ZERO, previsto: 1000, conta: 1000 } });
  });

  it("quando a previsão traz o número do contrato, ela é dele", () => {
    const r = contar([contrato("1", 6000), contrato("2", 2000)], [me(1500, { documento: "ct-2" }), me(800, { documento: "sem número", titulo: "901" })]);
    expect(r["2"]).toEqual({ ...ZERO, previsto: 1562, conta: 438 }); // 1.500 dele + 62 dos 800 (500 de 6.500 em aberto)
    expect(r["1"]).toEqual({ ...ZERO, previsto: 738, conta: 5262 });
  });

  it("previsão de outro fornecedor não mexe", () => {
    expect(contar([contrato("1", 6000)], [me(4000, { credorOrigem: "8", contraparte: "Outro" })])["1"]!.conta).toBe(6000);
  });
});

describe("previsão do mesmo fornecedor que o ERP não liga a nenhuma compra", () => {
  const solta = (valor: number, extra: Partial<PrevisaoAberta> = {}) => previsao(valor, { modulo: "CP", ...extra });

  it("sem saber se é a mesma compra, desconta e marca a dúvida", () => {
    expect(contar([contrato("1", 6000)], [solta(2000)])["1"]).toEqual({ ...ZERO, previsto: 2000, duvida: 2000, conta: 4000 });
  });

  it("a empresa disse que é a mesma compra: desconta sem dúvida; é outra compra: soma as duas", () => {
    expect(contar([contrato("1", 6000)], [solta(2000)], [], "descontar")["1"]).toEqual({ ...ZERO, previsto: 2000, conta: 4000 });
    expect(contar([contrato("1", 6000)], [solta(2000)], [], "somar")["1"]).toEqual({ ...ZERO, conta: 6000 });
  });

  it("vale também para planilha e cadastro à mão, pelo nome do fornecedor", () => {
    const daPlanilha = solta(2000, { integracaoId: null, credorOrigem: null, modulo: null, contraparte: "CONCRETO FORTE LTDA." });
    expect(contar([contrato("1", 6000)], [daPlanilha])["1"]).toEqual({ ...ZERO, previsto: 2000, duvida: 2000, conta: 4000 });
    expect(contar([contrato("1", 6000)], [{ ...daPlanilha, contraparte: null }])["1"]!.conta).toBe(6000);
  });

  it("o pedido que tem título próprio já está resolvido: a dúvida fica com os outros", () => {
    const r = contar([pedido("1", 1000, { tituloPrevisao: "900" }), pedido("2", 1000)], [previsao(400), solta(600, { titulo: "950" })]);
    expect(r).toEqual({ "1": { ...ZERO, previsto: 400, conta: 600 }, "2": { ...ZERO, previsto: 600, duvida: 600, conta: 400 } });
  });

  it("nunca desconta mais do que falta", () => {
    expect(contar([contrato("1", 1000)], [solta(9000)])["1"]).toEqual({ ...ZERO, previsto: 1000, duvida: 1000 });
  });
});

describe("adiantamento e faturamento direto", () => {
  it("o que já foi pago adiantado ao fornecedor sai do saldo: ele soma em Pago", () => {
    expect(contar([pedido("1", 1000), contrato("2", 3000)], [], [adiantamento(800)])).toEqual({ "1": { ...ZERO, adiantado: 200, conta: 800 }, "2": { ...ZERO, adiantado: 600, conta: 2400 } });
  });

  it("adiantamento já abatido nas notas não desconta de novo", () => {
    expect(contar([pedido("1", 1000)], [], [adiantamento(800), adiantamento(-500)])["1"]).toEqual({ ...ZERO, adiantado: 300, conta: 700 });
    expect(contar([pedido("1", 1000)], [], [adiantamento(800), adiantamento(-900)])["1"]).toEqual({ ...ZERO, conta: 1000 });
  });

  it("pedido de faturamento direto já está no saldo do contrato: só o contrato soma", () => {
    const r = contar([contrato("2", 5000, { fornecedorOrigem: "8", fornecedor: "Empreiteira" }), pedido("1", 1000, { contrato: "CT/2" })]);
    expect(r).toEqual({ "1": { ...ZERO, noContrato: 1000 }, "2": { ...ZERO, conta: 5000 } });
  });

  it("e a previsão desse pedido sai do contrato", () => {
    const r = contar([contrato("2", 5000, { fornecedorOrigem: "8", fornecedor: "Empreiteira" }), pedido("1", 1000, { contrato: "CT/2", tituloPrevisao: "900" })], [previsao(1000)]);
    expect(r).toEqual({ "1": { ...ZERO, noContrato: 1000 }, "2": { ...ZERO, previsto: 1000, conta: 4000 } });
  });

  it("contrato encerrado, sem saldo ou não autorizado não segura o valor do pedido", () => {
    expect(contar([pedido("1", 1000, { contrato: "CT/2" })])["1"]!.conta).toBe(1000);
    expect(contar([contrato("2", 0), pedido("1", 1000, { contrato: "CT/2" })])["1"]!.conta).toBe(1000);
    expect(contar([contrato("2", 5000, { situacao: "a_autorizar" }), pedido("1", 1000, { contrato: "CT/2" })])["1"]!.conta).toBe(1000);
  });
});

it("nome do fornecedor: ignora acento, caixa, pontuação e tipo de empresa", () => {
  expect(nomeComparavel("Construções São João Ltda.")).toBe(nomeComparavel("CONSTRUCOES SAO JOAO"));
  expect(nomeComparavel("Aço Bom S.A.")).toBe("aco bom");
  expect(nomeComparavel(null)).toBe("");
});

it("em qualquer combinação: as partes somam o saldo, nada fica negativo e nada é descontado além do que existe", () => {
  // Gerador simples e repetível: 400 cenários sorteados.
  let semente = 42;
  const sorteio = (n: number) => (semente = (semente * 1103515245 + 12345) % 2147483648) % n;
  for (let k = 0; k < 400; k++) {
    const compromissos = Array.from({ length: 1 + sorteio(6) }, (_, i): CompromissoNaConta => {
      const base = { fornecedorOrigem: String(sorteio(3)), fornecedor: `Fornecedor ${sorteio(3)}`, situacao: sorteio(5) === 0 ? ("a_autorizar" as const) : ("autorizado" as const), iniciado: sorteio(4) === 0 };
      return sorteio(2) === 0 ? contrato(String(i), sorteio(100_000), base) : pedido(String(i), sorteio(100_000), { ...base, tituloPrevisao: sorteio(2) === 0 ? String(900 + i) : null, contrato: sorteio(3) === 0 ? `CT/${sorteio(6)}` : null });
    });
    const previsoes = Array.from({ length: sorteio(7) }, () =>
      previsao(1 + sorteio(80_000), { titulo: String(900 + sorteio(6)), modulo: ["AC", "ME", "CP", null][sorteio(4)]!, credorOrigem: sorteio(4) === 0 ? null : String(sorteio(3)), contraparte: `Fornecedor ${sorteio(3)}`, documento: `CT ${sorteio(6)}` }),
    );
    const adiantamentos = Array.from({ length: sorteio(3) }, () => adiantamento(sorteio(50_000) - 10_000, { credorOrigem: String(sorteio(3)), contraparte: null }));
    const r = contar(compromissos, previsoes, adiantamentos, (["descobrir", "somar", "descontar"] as const)[k % 3]!);

    for (const c of compromissos) {
      const x = r[c.id]!;
      expect(Object.values(x).every((v) => Number.isInteger(v) && v >= 0)).toBe(true);
      expect(x.duvida).toBeLessThanOrEqual(x.previsto);
      expect(x.previsto + x.adiantado + x.noContrato + x.conta).toBe(assumido(c) ? c.saldo : 0);
    }
    const soma = (campo: "previsto" | "adiantado") => compromissos.reduce((s, c) => s + r[c.id]![campo], 0);
    expect(soma("previsto")).toBeLessThanOrEqual(previsoes.reduce((s, p) => s + p.valor, 0));
    expect(soma("adiantado")).toBeLessThanOrEqual(adiantamentos.reduce((s, a) => s + Math.max(0, a.valor), 0));
  }
});
