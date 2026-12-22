import { describe, expect, it } from "vitest";
import type { ComparativoMes } from "@/features/avanco/comparativo";
import type { LinhaEtapa } from "@/features/resultado/calculos";
import { SEM_COMPRAS, analisarObra as analisar } from "./analises";
import { andaresDaObra, estaAtrasada, montarCurva, preverCaixa, resultadoPrevisto, situacaoFisica, somarResultados } from "./calculos";

const HOJE = "2026-12-21";
const semNbsp = (t: string) => t.replaceAll("\u00a0", " ");

const etapa = (codigo: string | null, nome: string, orcado: number, pago: number, aPagar = 0, natureza: LinhaEtapa["natureza"] = "direto", pedidos = 0): LinhaEtapa => ({
  etapaId: codigo, codigo, nome, natureza, orcado: orcado * 100, pago: pago * 100, aPagar: aPagar * 100, previsao: 0, pedidos: pedidos * 100,
});
/** Sem pedidos nem contratos, a menos que o teste diga. */
const analisarObra = (e: Omit<Parameters<typeof analisar>[0], "compras"> & { compras?: Partial<typeof SEM_COMPRAS> }) => analisar({ ...e, compras: { ...SEM_COMPRAS, ...e.compras } });
const mes = (competencia: string, planejadoAcumBps: number | null, realizadoAcumBps: number | null): ComparativoMes => ({
  competencia, planejadoMesBps: null, planejadoAcumBps, realizadoMesBps: null, realizadoAcumBps, desvioAcumBps: null,
});

describe("resultadoPrevisto", () => {
  const etapas = [etapa("1", "Fundação", 100, 80, 40), etapa("2", "Estrutura", 300, 10)]; // no fim: 120 + 300

  it("receita contratada menos o custo no fim; sem contratada, o recebido mais o que falta receber", () => {
    expect(resultadoPrevisto({ contratada: 600_00, recebida: 1, aReceber: 2 }, etapas, "ativa")).toEqual({ receita: 600_00, custo: 420_00, resultado: 180_00, bps: 3000 });
    expect(resultadoPrevisto({ contratada: null, recebida: 300_00, aReceber: 100_00 }, etapas, "ativa")).toEqual({ receita: 400_00, custo: 420_00, resultado: -20_00, bps: -500 });
  });

  it("sem receita nenhuma não há resultado, e a obra não derruba o total das outras", () => {
    const sem = resultadoPrevisto({ contratada: null, recebida: 0, aReceber: 0 }, etapas, "ativa");
    expect(sem).toEqual({ receita: null, custo: 420_00, resultado: null, bps: null });
    const com = resultadoPrevisto({ contratada: 600_00, recebida: 0, aReceber: 0 }, etapas, "ativa");
    expect(somarResultados([com, sem, com])).toEqual({ receita: 1_200_00, custo: 840_00, resultado: 360_00, bps: 3000 });
    expect(somarResultados([sem])).toMatchObject({ resultado: null, bps: null });
    // Contratada zero foi informada: aí o prejuízo é de verdade.
    expect(resultadoPrevisto({ contratada: 0, recebida: 0, aReceber: 0 }, etapas, "ativa")).toMatchObject({ resultado: -420_00, bps: null });
  });

  it("sem orçamento, o gasto até hoje não vira custo no fim: a obra não mostra um lucro que não existe", () => {
    const receita = { contratada: 600_00, recebida: 0, aReceber: 0 };
    const sem = resultadoPrevisto(receita, [etapa(null, "Sem etapa", 0, 20)], "ativa");
    expect(sem).toEqual({ receita: 600_00, custo: null, resultado: null, bps: null });
    const com = resultadoPrevisto(receita, etapas, "ativa");
    expect(somarResultados([com, sem])).toEqual(com);
  });

  it("obra concluída custou o que gastou e ainda deve, com ou sem orçamento", () => {
    const receita = { contratada: 600_00, recebida: 0, aReceber: 0 };
    expect(resultadoPrevisto(receita, etapas, "concluida")).toEqual({ receita: 600_00, custo: 130_00, resultado: 470_00, bps: 7833 });
    expect(resultadoPrevisto(receita, [etapa(null, "Sem etapa", 0, 20)], "concluida")).toMatchObject({ custo: 20_00, resultado: 580_00 });
    // Pedido ainda aberto numa obra concluída continua sendo compromisso.
    expect(resultadoPrevisto(receita, [etapa("1", "Fundação", 100, 20, 0, "direto", 30)], "concluida").custo).toBe(50_00);
    // Concluída sem nenhum custo lançado: o orçado ainda é a melhor resposta; sem ele, não há resposta.
    expect(resultadoPrevisto(receita, [etapa("1", "Fundação", 100, 0)], "concluida").custo).toBe(100_00);
    expect(resultadoPrevisto(receita, [], "concluida")).toMatchObject({ custo: null, resultado: null });
  });
});

describe("preverCaixa", () => {
  const movimentos = [
    { vencimento: "2026-12-10", entra: 0, sai: 100 }, // vencida: sai já
    { vencimento: "2027-01-20", entra: 50, sai: 0 }, // 30 dias
    { vencimento: "2027-01-21", entra: 0, sai: 400 }, // 31 dias
    { vencimento: "2027-04-20", entra: 1000, sai: 0 }, // 120 dias
    { vencimento: "2027-04-21", entra: 0, sai: 9999 }, // 121: fora
    { vencimento: null, entra: 7, sai: 3 },
  ];

  it("saldo em cada prazo, com vencidas nos primeiros 30 dias e o resto fora", () => {
    const c = preverCaixa(200, movimentos, HOJE);
    expect(c.pontos.map((p) => [p.dias, p.data, p.saldo])).toEqual([
      [0, "2026-12-21", 200],
      [30, "2027-01-20", 150],
      [45, "2027-02-04", -250],
      [60, "2027-02-19", -250],
      [90, "2027-03-21", -250],
      [120, "2027-04-20", 750],
    ]);
    expect(c).toMatchObject({ entra: 1050, sai: 500, semVencimento: { entra: 7, sai: 3 } });
  });

  it("acha o dia em que fica negativo e o pior saldo, mesmo que o fim do prazo seja positivo", () => {
    expect(preverCaixa(200, movimentos, HOJE).negativo).toEqual({ desde: "2027-01-21", pior: -250, em: "2027-01-21" });
    expect(preverCaixa(1000, movimentos, HOJE).negativo).toBeNull();
  });

  it("já negativo hoje: conta desde hoje e segue até o pior dia", () => {
    expect(preverCaixa(-10, [], HOJE).negativo).toEqual({ desde: HOJE, pior: -10, em: HOJE });
    expect(preverCaixa(-10, movimentos, HOJE).negativo).toEqual({ desde: HOJE, pior: -460, em: "2027-01-21" });
  });
});

describe("montarCurva", () => {
  const avanco = [mes("2026-11-01", 3000, 2500), mes("2026-12-01", 4000, null), mes("2027-01-01", 6000, null)];

  it("vai do início ao fim da obra; pago acumula e para no mês atual", () => {
    const c = montarCurva({ avanco, pagoPorMes: [{ mes: "2026-10", valor: 100 }, { mes: "2026-12", valor: 150 }], orcado: 1000, inicio: "2026-10-05", fim: "2027-02-10", hoje: HOJE });
    expect(c.map((p) => [p.mes, p.previsto, p.executado, p.pago])).toEqual([
      ["2026-10", null, null, 1000],
      ["2026-11", 3000, 2500, 1000],
      ["2026-12", 4000, null, 2500],
      ["2027-01", 6000, null, null],
      ["2027-02", null, null, null],
    ]);
  });

  it("sem orçado não há percentual pago; sem nada, não há curva", () => {
    expect(montarCurva({ avanco, pagoPorMes: [{ mes: "2026-10", valor: 100 }], orcado: 0, inicio: null, fim: null, hoje: HOJE }).every((p) => p.pago === null)).toBe(true);
    expect(montarCurva({ avanco: [], pagoPorMes: [], orcado: 1000, inicio: "2026-01-01", fim: "2027-01-01", hoje: HOJE })).toEqual([]);
  });

  it("data absurda não gera milhares de meses", () => {
    expect(montarCurva({ avanco, pagoPorMes: [], orcado: 0, inicio: "1900-01-01", fim: null, hoje: HOJE })).toHaveLength(120);
  });
});

it("situação física compara o executado com o previsto do MESMO mês", () => {
  expect(situacaoFisica([mes("2026-10-01", 2000, 1800), mes("2026-11-01", 3000, 2500), mes("2026-12-01", 4000, null)])).toEqual({ mes: "2026-11", executado: 2500, previsto: 3000 });
  expect(situacaoFisica([mes("2026-10-01", 2000, null)])).toBeNull();
});

it("atraso conta a partir de um ponto; sem previsto não há como dizer", () => {
  const f = (executado: number, previsto: number | null) => ({ mes: "2026-11", executado, previsto });
  expect([f(4000, 4100), f(4000, 4099), f(4000, 3000), f(4000, null), null].map(estaAtrasada)).toEqual([true, false, false, false, false]);
});

describe("andaresDaObra", () => {
  it("só custo direto com etapa, de baixo para cima pela EDT; o chão fica acima da fundação", () => {
    const r = andaresDaObra([etapa("10", "Pintura", 1, 0), etapa("2", "FUNDAÇÕES", 1, 0), etapa("1", "Serviços preliminares", 1, 0), etapa("3", "Estrutura", 1, 0), etapa("90", "Administração", 1, 0, 0, "indireto"), etapa(null, "Sem etapa", 0, 5)]);
    expect(r.andares.map((a) => a.nome)).toEqual(["Serviços preliminares", "FUNDAÇÕES", "Estrutura", "Pintura"]);
    expect(r.subsolo).toBe(2);
    expect(andaresDaObra([etapa("1", "Terraplenagem", 1, 0)]).subsolo).toBe(0);
  });

  it("muitas etapas: as menores viram um andar, sem perder valor", () => {
    const muitas = Array.from({ length: 20 }, (_, i) => etapa(String(i + 1), `E${i + 1}`, (i + 1) * 10, i));
    const { andares } = andaresDaObra(muitas);
    expect(andares).toHaveLength(12);
    expect(andares.at(-1)!.nome).toBe("Outras 9 etapas");
    expect(andares.reduce((s, a) => s + a.soma.orcado, 0)).toBe(muitas.reduce((s, e) => s + e.orcado, 0));
  });
});

describe("analisarObra", () => {
  it("a obra inteira acima do orçado vem antes das etapas; os pontos batem com os percentuais da tela", () => {
    const r = analisarObra({
      etapas: [etapa("1", "Fundação", 1000, 1500), etapa("2", "Estrutura", 1000, 900)],
      fisico: { mes: "2026-11", executado: 3939, previsto: 4465 }, // na tela, 39% e 45%
      caixa: preverCaixa(0, [], HOJE),
      vencidas: 0,
    });
    expect(r.map((a) => [a.titulo, semNbsp(a.detalhe)])).toEqual([
      ["Obra acima do orçado", "O comprometido passou R$ 400,00, 20,0% do orçado."],
      ["Fundação acima do orçado", "Passou R$ 500,00, 50,0% da etapa."],
      ["Obra atrás do previsto", "Faltaram 6 pontos em novembro."],
    ]);
  });

  const caixaBom = preverCaixa(100, [], HOJE);
  const textos = (a: ReturnType<typeof analisarObra>) => a.map((x) => [x.tom, x.titulo, semNbsp(x.detalhe)]);

  it("problemas primeiro, com o número que importa", () => {
    const r = analisarObra({
      etapas: [etapa("1", "Fundação", 2_230_000, 2_300_000, 70_000), etapa("2", "Estrutura", 1000, 1010), etapa("3", "Cobertura", 5_000_000, 0), etapa(null, "Sem etapa", 0, 12_000)],
      fisico: { mes: "2026-11", executado: 3600, previsto: 4400 },
      caixa: preverCaixa(100_00, [{ vencimento: "2027-03-10", entra: 0, sai: 384_100_00 }], HOJE),
      vencidas: 18_000_00,
    });
    expect(textos(r)).toEqual([
      ["alerta", "Fundação acima do orçado", "Passou R$ 140.000,00, 6,3% da etapa. Mais 1 etapa passou."],
      ["alerta", "Obra atrás do previsto", "Faltaram 8 pontos em novembro."],
      ["alerta", "Caixa negativo em março", "Faltam R$ 384.000,00 até 10/03/2027."],
      ["alerta", "Contas vencidas em aberto", "R$ 18.000,00 já passaram do vencimento."],
      ["alerta", "Custo fora das etapas", "R$ 12.000,00 não têm etapa do orçamento."],
    ]);
  });

  it("sem problemas, diz o que está bem; o que não dá para avaliar fica de fora", () => {
    expect(textos(analisarObra({ etapas: [etapa("1", "Fundação", 100, 50)], fisico: { mes: "2026-11", executado: 3650, previsto: 3700 }, caixa: caixaBom, vencidas: 0 }))).toEqual([
      ["bom", "Etapas dentro do orçado", "Nenhuma etapa passou do que foi orçado."],
      ["bom", "Obra em dia com o previsto", "37% executado em novembro."],
      ["bom", "Caixa positivo por 120 dias", "O que entra cobre o que vence no período."],
    ]);
    expect(analisarObra({ etapas: [], fisico: null, caixa: preverCaixa(0, [], HOJE), vencidas: 0 })).toEqual([]);
    // Só os custos foram lançados: sem nenhuma receita, não se diz que falta dinheiro.
    expect(textos(analisarObra({ etapas: [etapa("1", "Fundação", 100, 150)], fisico: null, caixa: null, vencidas: 0 })).map((a) => a[1])).toEqual(["Obra acima do orçado", "Fundação acima do orçado"]);
  });

  it("obra que já pagou mais do que recebeu", () => {
    const detalhe = (caixa: ReturnType<typeof preverCaixa>) => semNbsp(analisarObra({ etapas: [], fisico: null, caixa, vencidas: 0 })[0]!.detalhe);
    expect(detalhe(preverCaixa(-5_000_00, [], HOJE))).toBe("Faltam R$ 5.000,00 hoje.");
    expect(detalhe(preverCaixa(-5_000_00, [{ vencimento: "2027-01-05", entra: 0, sai: 1_000_00 }], HOJE))).toBe("Faltam R$ 5.000,00 hoje. Chega a R$ 6.000,00 em 05/01/2027.");
  });

  it("compras: entrega atrasada e valor que pode já estar no contas a pagar levam a Suprimentos", () => {
    const base = { etapas: [etapa("1", "Fundação", 100, 50)], fisico: null, caixa: null, vencidas: 0 };
    const r = analisarObra({ ...base, compras: { emDuvida: 200_000_00, atrasados: 2, porEntregar: 90_000_00 } });
    expect(r.filter((a) => a.destino === "suprimentos").map((a) => [a.titulo, semNbsp(a.detalhe)])).toEqual([
      ["Entregas atrasadas", "2 pedidos passaram da data, com R$ 90.000,00 por entregar."],
      ["Compras a conferir", "R$ 200.000,00 parecem já estar no contas a pagar e não foram somados de novo."],
    ]);
    expect(analisarObra(base).some((a) => a.destino === "suprimentos")).toBe(false);
  });
});
