import { describe, expect, it } from "vitest";
import { comprometido, somar } from "@/features/resultado/calculos";
import { type Comparacao, type Pedaco, barrasDeInsumo, fisicoDoMes, montarFoto, quadroFinanceiro, quadroTecnico, saldoEmCaixa } from "./calculos";
import { guardadoSchema } from "./foto";

const FUNDACAO = "11111111-1111-4111-8111-111111111111";
const ESTRUTURA = "22222222-2222-4222-8222-222222222222";

const etapa = (id: string, codigo: string, nome: string) => ({ etapaId: id, codigo, nome, natureza: "direto" as const, grupo: "material" as const, vencimento: null });
const F = etapa(FUNDACAO, "01", "Fundação");
const E = etapa(ESTRUTURA, "02", "Estrutura");
const CAIXA = { etapaId: null, codigo: null, nome: null, natureza: null, grupo: null, vencimento: null };

/** Novembro de 2026, em reais redondos. */
const PEDACOS: Pedaco[] = [
  { ...F, parte: "orcado", grupo: null, valor: 1_000_00 },
  { ...E, parte: "orcado", grupo: null, valor: 4_000_00 },
  { ...F, parte: "pago", valor: 900_00 },
  { ...F, parte: "pago", grupo: "mao_obra_direta", valor: 200_00 },
  { ...E, parte: "nota", valor: 500_00, vencimento: "2026-11-20" }, // venceu e só foi paga em dezembro
  { ...E, parte: "nota", grupo: "servicos", valor: 300_00, vencimento: "2026-12-30" }, // 30 dias
  { ...E, parte: "previsao", valor: 100_00, vencimento: "2026-12-31" }, // 31 dias
  { ...E, parte: "previsao", valor: 50_00 }, // sem vencimento
  { ...E, parte: "pedidos", grupo: null, valor: 700_00 },
  { ...E, parte: "depois", valor: 9_999_00 },
  { ...CAIXA, parte: "recebido", valor: 1_500_00 },
  { ...CAIXA, parte: "aportes", valor: 400_00 },
  { ...CAIXA, parte: "devolucao", valor: 100_00 },
  { ...CAIXA, parte: "a_receber", valor: 5_000_00 },
];

const montar = (pedacos: Pedaco[], resto: Partial<Parameters<typeof montarFoto>[0]> = {}) =>
  montarFoto({ ate: "2026-11-30", pedacos, fisico: { mes: "2026-11", executado: 4800, previsto: 5000 }, comPedidos: true, erpLidoEm: new Date("2026-12-04T10:40:00Z"), ...resto });
const foto = montar(PEDACOS).foto;

describe("montarFoto", () => {
  it("reparte por etapa, e o que chegou depois do mês fica de fora", () => {
    expect(foto.etapas).toEqual([
      { etapaId: FUNDACAO, codigo: "01", nome: "Fundação", natureza: "direto", orcado: 1_000_00, pago: 1_100_00, aPagar: 0, previsao: 0, pedidos: 0 },
      { etapaId: ESTRUTURA, codigo: "02", nome: "Estrutura", natureza: "direto", orcado: 4_000_00, pago: 0, aPagar: 950_00, previsao: 150_00, pedidos: 700_00 },
    ]);
    expect(montar(PEDACOS).depois).toBe(9_999_00);
  });

  it("as somas fecham: insumos com pedidos dão o comprometido, e os prazos dão o a pagar", () => {
    const soma = somar(foto.etapas);
    expect(barrasDeInsumo(foto).reduce((s, b) => s + b.valor, 0)).toBe(comprometido(soma));
    expect(foto.prazos.faixas.reduce((s, f) => s + f.comNota + f.previsao, foto.prazos.semVencimento)).toBe(soma.aPagar);
  });

  it("conta os prazos a partir do último dia do mês, não de hoje", () => {
    const prazo = (faixa: string) => foto.prazos.faixas.find((f) => f.faixa === faixa);
    expect(prazo("vencidas")).toEqual({ faixa: "vencidas", comNota: 500_00, previsao: 0 });
    expect(prazo("ate30")).toEqual({ faixa: "ate30", comNota: 300_00, previsao: 0 });
    expect(prazo("ate45")).toEqual({ faixa: "ate45", comNota: 0, previsao: 100_00 });
    expect(foto.prazos.semVencimento).toBe(50_00);
  });

  it("volta igual depois de guardada", () => {
    const guardado = { versao: 1, foto, anterior: { mes: "2026-10", foto } };
    expect(guardadoSchema.parse(JSON.parse(JSON.stringify(guardado)))).toEqual(guardado);
    const retrato = {
      ...foto,
      obra: { dataInicio: "2026-03-01", dataFimPrevista: "2027-12-31", status: "ativa" as const },
      receita: { contratada: 6_000_00, recebida: 1_500_00, aReceber: 5_000_00 },
      apropriacao: { semEtapa: 0, semItem: 0 },
      suprimentos: null,
    };
    const v2 = { versao: 2, foto: retrato, anterior: { mes: "2026-10", foto: retrato } };
    expect(guardadoSchema.parse(JSON.parse(JSON.stringify(v2)))).toEqual(v2);
  });

  it("custo sem etapa e em categoria de receita continua na soma", () => {
    const { foto: f } = montar([{ ...CAIXA, parte: "pago", natureza: "indireto", grupo: "receita", valor: 10_00 }]);
    expect(f.etapas).toMatchObject([{ etapaId: null, nome: "Sem etapa do orçamento", natureza: "indireto", pago: 10_00 }]);
    expect(f.insumos).toEqual([{ grupo: "outros", pago: 10_00, aPagar: 0, previsao: 0 }]);
  });
});

describe("saldoEmCaixa", () => {
  it("é o que entrou menos o que saiu", () => expect(saldoEmCaixa(foto)).toBe(1_500_00 + 400_00 - 1_100_00 - 100_00));
  it("não acusa falta de dinheiro em obra sem nenhuma receita lançada", () => {
    expect(saldoEmCaixa(montar([{ ...F, parte: "pago", valor: 900_00 }]).foto)).toBeNull();
  });
  it("receita ainda a receber já basta para mostrar o saldo", () => {
    expect(saldoEmCaixa(montar([{ ...F, parte: "pago", valor: 900_00 }, { ...CAIXA, parte: "a_receber", valor: 1 }]).foto)).toBe(-900_00);
  });
});

describe("quadros do mês", () => {
  const outubro = montar([
    { ...F, parte: "orcado", grupo: null, valor: 5_000_00 },
    { ...F, parte: "pago", valor: 800_00 },
    { ...F, parte: "nota", valor: 100_00, vencimento: "2026-11-20" },
    { ...F, parte: "pedidos", grupo: null, valor: 600_00 },
    { ...CAIXA, parte: "recebido", valor: 1_000_00 },
  ], { ate: "2026-10-31", fisico: { mes: "2026-10", executado: 4400, previsto: 4500 } }).foto;
  const anterior: Comparacao = { mes: "2026-10", foto: outubro, fechado: true };
  const resumo = (linhas: ReturnType<typeof quadroTecnico>) => Object.fromEntries(linhas.map((l) => [l.chave, [l.anterior, l.atual, l.noMes]]));

  it("compara com o mês anterior fechado", () => {
    expect(resumo(quadroTecnico("2026-11", foto, anterior))).toEqual({
      executado: [4400, 4800, 400],
      previsto: [4500, 5000, 500],
      orcado: [5_000_00, 5_000_00, 0],
      comprometido: [1_500_00, 2_750_00, 1_250_00],
      doOrcado: [3000, 5500, 2500],
      financeiro: [1600, 2200, 600],
    });
    expect(resumo(quadroFinanceiro(foto, anterior))).toEqual({
      pago: [800_00, 1_100_00, 300_00],
      aPagar: [100_00, 950_00, 850_00],
      pedidos: [600_00, 700_00, 100_00],
      recebido: [1_000_00, 1_500_00, 500_00],
      aportes: [0, 400_00, 400_00],
      devolucao: [0, 100_00, 100_00],
      saldo: [200_00, 700_00, 500_00],
    });
  });

  it("sem o anterior fechado, só compara o que tem data", () => {
    const aberto = { ...anterior, fechado: false };
    const tecnico = resumo(quadroTecnico("2026-11", foto, aberto));
    expect(tecnico.executado).toEqual([4400, 4800, 400]);
    for (const chave of ["orcado", "comprometido", "doOrcado", "financeiro"]) expect(tecnico[chave]!.filter((v) => v === null), chave).toHaveLength(2);
    const financeiro = resumo(quadroFinanceiro(foto, aberto));
    expect(financeiro).toMatchObject({ pago: [800_00, 1_100_00, 300_00], aPagar: [null, 950_00, null], pedidos: [null, 700_00, null], saldo: [200_00, 700_00, 500_00] });
  });

  it("no primeiro mês da obra não há com que comparar", () => {
    for (const l of [...quadroTecnico("2026-11", foto, null), ...quadroFinanceiro(foto, null)]) expect([l.anterior, l.noMes], l.chave).toEqual([null, null]);
  });

  it("medição que não chegou não vira obra parada", () => {
    const dezembro = { ...foto, fisico: { mes: "2026-11", executado: 4800, previsto: 5000 } };
    const [executado, previsto] = quadroTecnico("2026-12", dezembro, { mes: "2026-11", foto, fechado: true });
    expect(executado).toMatchObject({ anterior: 4800, atual: 4800, noMes: null, nota: "medição de novembro" });
    expect(previsto).toMatchObject({ atual: 5000, noMes: null, nota: "de novembro" });
  });

  it("o que falta não vira zero", () => {
    const vazia = montar([{ ...CAIXA, natureza: "direto", parte: "pago", grupo: "material", valor: 10_00 }], { fisico: null, comPedidos: false }).foto;
    const tecnico = quadroTecnico("2026-11", vazia, null);
    expect(tecnico.filter((l) => l.atual === null).map((l) => [l.chave, l.falta])).toEqual([["executado", "sem medição"], ["previsto", "sem previsto"], ["orcado", "sem orçado"], ["doOrcado", "sem orçado"], ["financeiro", "sem orçado"]]);
    expect(tecnico.some((l) => l.alerta)).toBe(false);
    const financeiro = quadroFinanceiro(vazia, null);
    expect(financeiro.map((l) => l.chave)).not.toContain("pedidos");
    expect(financeiro.at(-1)).toMatchObject({ chave: "saldo", atual: null, falta: "sem receita", total: true });
  });

  it("avisa quando passa do orçado e quando o caixa fica negativo", () => {
    const estourada = montar([{ ...F, parte: "orcado", grupo: null, valor: 100_00 }, { ...F, parte: "pago", valor: 101_00 }, { ...CAIXA, parte: "recebido", valor: 1_00 }]).foto;
    expect(quadroTecnico("2026-11", estourada, null).filter((l) => l.alerta).map((l) => l.chave)).toEqual(["comprometido", "doOrcado"]);
    expect(quadroFinanceiro(estourada, null).filter((l) => l.alerta).map((l) => l.chave)).toEqual(["saldo"]);
  });

  it("o adiantamento de cliente aparece quando existe, para o saldo fechar", () => {
    const f = montar([...PEDACOS, { ...CAIXA, parte: "adiantamentos", valor: 250_00 }]).foto;
    const valor = (chave: string) => quadroFinanceiro(f, null).find((l) => l.chave === chave)!.atual!;
    expect(valor("saldo")).toBe(valor("recebido") + valor("aportes") + valor("adiantamentos") - valor("pago") - valor("devolucao"));
  });
});

describe("barrasDeInsumo", () => {
  it("do maior para o menor, com pedidos e contratos no fim", () => {
    expect(barrasDeInsumo(foto).map((b) => [b.nome, b.valor])).toEqual([
      ["Materiais", 1_550_00],
      ["Serviços", 300_00],
      ["Mão de obra direta (MOD)", 200_00],
      ["Pedidos e contratos", 700_00],
    ]);
    expect(barrasDeInsumo(foto)[0]).toMatchObject({ pago: 900_00, comNota: 500_00, previsao: 150_00, pedidos: 0 });
  });
});

describe("fisicoDoMes", () => {
  const linha = (mes: string, planejado: number | null, realizado: number | null) => ({ competencia: `${mes}-01`, planejadoMesBps: null, planejadoAcumBps: planejado, realizadoMesBps: null, realizadoAcumBps: realizado, desvioAcumBps: null });
  const avanco = [linha("2026-09", 2000, 1900), linha("2026-10", 3000, 2800), linha("2026-11", 4000, null), linha("2026-12", 5000, null)];

  it("usa a medição do mês ou a última antes dele, com o previsto do mesmo mês", () => {
    expect(fisicoDoMes(avanco, "2026-09")).toEqual({ mes: "2026-09", executado: 1900, previsto: 2000 });
    expect(fisicoDoMes(avanco, "2026-12")).toEqual({ mes: "2026-10", executado: 2800, previsto: 3000 });
  });
  it("sem medição nenhuma, diz só o previsto", () => {
    expect(fisicoDoMes(avanco.slice(2), "2026-11")).toEqual({ mes: "2026-11", executado: null, previsto: 4000 });
    expect(fisicoDoMes([], "2026-11")).toBeNull();
  });
});

/**
 * Uma foto guardada na versão 1. O mês fechado não muda: se este teste quebrar, o RGO que alguém já fechou passou a
 * mostrar outro número. Crie uma versão nova da foto em vez de ajustar o esperado.
 */
describe("foto guardada (versão 1)", () => {
  const GUARDADA: unknown = JSON.parse(
    `{"versao":1,"anterior":null,"foto":{"ate":"2026-11-30","etapas":[{"etapaId":"${ESTRUTURA}","codigo":"02","nome":"Estrutura","natureza":"direto","orcado":1490000000,"pago":638000000,"aPagar":121500000,"previsao":41500000,"pedidos":90000000}],"insumos":[{"grupo":"material","pago":438000000,"aPagar":100000000,"previsao":41500000},{"grupo":"servicos","pago":200000000,"aPagar":21500000,"previsao":0}],"prazos":{"faixas":[{"faixa":"vencidas","comNota":0,"previsao":0},{"faixa":"ate30","comNota":80000000,"previsao":0},{"faixa":"ate45","comNota":0,"previsao":41500000},{"faixa":"ate60","comNota":0,"previsao":0},{"faixa":"ate90","comNota":0,"previsao":0},{"faixa":"ate120","comNota":0,"previsao":0},{"faixa":"mais120","comNota":0,"previsao":0}],"semVencimento":0},"caixa":{"recebido":700000000,"aportes":50000000,"adiantamentos":0,"devolucao":10000000,"temEntrada":true},"fisico":{"mes":"2026-11","executado":4800,"previsto":5000},"comPedidos":true,"erpLidoEm":"2026-12-04T10:40:00.000Z"}}`,
  );
  it("mostra os mesmos números de sempre", () => {
    const { foto: f } = guardadoSchema.parse(GUARDADA);
    const valores = [...quadroTecnico("2026-11", f, null), ...quadroFinanceiro(f, null)].map((l) => [l.rotulo, l.atual]);
    expect(valores).toEqual([
      ["Executado", 4800], ["Previsto", 5000], ["Orçado", 1490000000], ["Comprometido", 849500000], ["Do orçado", 5701], ["Pago do orçado", 4282],
      ["Contas pagas", 638000000], ["Contas a pagar", 121500000], ["Pedidos e contratos", 90000000], ["Recebido", 700000000],
      ["Aportes dos sócios", 50000000], ["Devolução aos sócios", 10000000], ["Saldo em caixa", 102000000],
    ]);
    expect(barrasDeInsumo(f).map((b) => b.valor)).toEqual([538000000, 221500000, 90000000]);
  });
});
