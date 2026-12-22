import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  CREDENCIAIS_FAKE,
  type FakeSienge,
  empreendimento,
  iniciarFakeSienge,
  itemOrcamentoFake,
  parcelaPagarFake,
  parcelaReceberFake,
} from "@/test/fake-sienge";
import { ContadorChamadas, ErroLimiteDiario } from "../erp/contador";
import { LimitadorTaxa } from "../erp/rate-limit";
import { SiengeAdapter, mensagemDeErro } from "./adapter";
import { resolverBase } from "./client";

let fake: FakeSienge;

beforeAll(async () => {
  fake = await iniciarFakeSienge("demo");
});
afterAll(async () => {
  await fake.fechar();
});
beforeEach(() => {
  fake.dados = { empreendimentos: [], parcelasPagar: [], parcelasReceber: [], itensOrcamento: [] };
  fake.chamadas.clear();
  fake.log.length = 0;
  fake.falhas = {};
});

const adapter = (extra: Partial<ConstructorParameters<typeof SiengeAdapter>[0]> = {}) =>
  new SiengeAdapter({
    endereco: fake.url,
    ...CREDENCIAIS_FAKE,
    indexadorCorrecaoId: 1,
    mapeamento: { valorPagamento: "liquido" },
    escalaPercentual: "0-100",
    permitirCustom: true,
    // Sem esperas reais: limitadores folgados e backoff mínimo.
    limitadores: { rest: new LimitadorTaxa(10_000, 6_000_000), bulk: new LimitadorTaxa(10_000, 6_000_000) },
    http: { baseBackoffMs: 1, maxBackoffMs: 5, timeoutMs: 5000 },
    hoje: () => "2026-10-04",
    ...extra,
  });

const marco = { inicio: "2026-03-01", fim: "2026-03-31" };
const competencia = (periodo = marco) => ({ criterio: "competencia" as const, periodo });

describe("resolverBase (anti-SSRF)", () => {
  it("monta as URLs do Sienge a partir do subdomínio", () => {
    const b = resolverBase("MinhaConstrutora", false);
    expect(b.rest).toBe("https://api.sienge.com.br/minhaconstrutora/public/api/v1");
    expect(b.bulk).toBe("https://api.sienge.com.br/minhaconstrutora/public/api/bulk-data/v1");
  });

  it("recusa URL completa em produção e subdomínios inválidos", () => {
    expect(() => resolverBase("http://127.0.0.1:8080/x", false)).toThrow(/apenas o subdomínio/);
    expect(() => resolverBase("https://evil.com", false)).toThrow(/apenas o subdomínio/);
    for (const ruim of ["a.b", "com espaço", "-x", "x-", "x/y", "../x", ""]) {
      expect(() => resolverBase(ruim, true)).toThrow(/inválido/);
    }
  });

  it("aceita URL completa só quando liberado (dev/teste)", () => {
    expect(resolverBase("http://127.0.0.1:9/demo/", true).rest).toBe("http://127.0.0.1:9/demo/public/api/v1");
  });
});

describe("testarConexao", () => {
  it("conecta e informa quantos empreendimentos há", async () => {
    fake.dados.empreendimentos = [empreendimento(101, "Obra A"), empreendimento(102, "Obra B")];
    const r = await adapter().testarConexao();
    expect(r).toEqual({ ok: true, detalhe: expect.stringContaining("2 empreendimento(s)") });
  });

  it("credenciais erradas: mensagem clara, sem repetir tentativas", async () => {
    const r = await adapter({ senha: "errada" }).testarConexao();
    expect(r).toEqual({ ok: false, erro: expect.stringContaining("recusou o usuário/senha") });
    expect(fake.chamadas.get("/v1/enterprises")).toBe(1);
  });

  it("subdomínio/endereço inválido vira mensagem, não exceção", async () => {
    const ruim = adapter({ endereco: "x.y", permitirCustom: false });
    expect(await ruim.testarConexao()).toEqual({ ok: false, erro: expect.stringContaining("inválido") });
    const semSenha = adapter({ senha: "" });
    expect(await semSenha.testarConexao()).toEqual({ ok: false, erro: expect.stringContaining("obrigatórios") });
  });

  it("servidor fora do ar: erro de rede legível", async () => {
    const a = adapter({ endereco: "http://127.0.0.1:1/demo", http: { baseBackoffMs: 1, maxBackoffMs: 2, maxTentativas: 2, timeoutMs: 500 } });
    expect(await a.testarConexao()).toEqual({ ok: false, erro: expect.stringContaining("Não foi possível conectar") });
  });
});

describe("listarObras", () => {
  it("percorre todas as páginas (limit 200)", async () => {
    fake.dados.empreendimentos = Array.from({ length: 450 }, (_, i) => empreendimento(i + 1, `Obra ${i + 1}`, i % 2 ? "2" : "3"));
    const obras = await adapter().listarObras();
    expect(obras).toHaveLength(450);
    expect(obras[0]).toMatchObject({ idOrigem: "1", nome: "Obra 1", tipo: "Centro de custo", empresaOrigem: "Construtora Demo" });
    expect(obras[1]!.tipo).toBe("Obra");
    expect(fake.chamadas.get("/v1/enterprises")).toBe(3); // 200 + 200 + 50
    expect(fake.log.map((l) => l.query.get("offset"))).toEqual(["0", "200", "400"]);
  });
});

describe("lerLancamentos", () => {
  const itens = (lote: Awaited<ReturnType<SiengeAdapter["lerLancamentos"]>>) => lote.parcelas.flatMap((p) => p.itens);

  it("contas a pagar por competência, com os parâmetros obrigatórios do Sienge", async () => {
    fake.dados.parcelasPagar = [
      parcelaPagarFake(1, { billDate: "2026-01-10" }),
      parcelaPagarFake(2, { billDate: "2026-03-10", balanceAmount: 500, payments: [] }),
    ];
    const lote = await adapter().lerLancamentos("custo", competencia({ inicio: "2026-01-01", fim: "2026-03-31" }));
    expect(itens(lote).map((i) => [i.titulo, i.parcela, i.situacao])).toEqual([
      ["10", "1", "realizado"],
      ["20", "2", "a_realizar"],
    ]);
    const chamada = fake.log[0]!.query;
    expect(chamada.get("startDate")).toBe("2026-01-01");
    expect(chamada.get("endDate")).toBe("2026-03-31");
    expect(chamada.get("selectionType")).toBe("B");
    expect(chamada.get("correctionIndexerId")).toBe("1");
    expect(chamada.get("correctionDate")).toBe("2026-10-04");
    expect(chamada.get("withBankMovements")).toBe("false");
    expect(fake.log).toHaveLength(1); // uma consulta só, seja qual for o tamanho do período
  });

  it("período sem parcelas (404 do Sienge) é lote vazio, não erro", async () => {
    expect(await adapter().lerLancamentos("custo", competencia())).toEqual({ parcelas: [], descartadas: [] });
  });

  it("por vencimento e por pagamento acha a conta que está fora da competência", async () => {
    fake.dados.parcelasPagar = [
      parcelaPagarFake(1, { billDate: "2025-06-10", dueDate: "2026-03-20", balanceAmount: 100, payments: [] }),
      parcelaPagarFake(2, { billDate: "2025-06-10", dueDate: "2025-07-10", payments: [{ sequencialNumber: 1, operationTypeName: "Pagamento", netAmount: 100, paymentDate: "2026-03-05" }] }),
    ];
    const titulos = async (criterio: "competencia" | "vencimento" | "pagamento") =>
      (await adapter().lerLancamentos("custo", { criterio, periodo: marco })).parcelas.map((p) => p.documento.titulo);
    expect(await titulos("competencia")).toEqual([]);
    expect(await titulos("vencimento")).toEqual(["10"]);
    expect(await titulos("pagamento")).toEqual(["20"]);
    expect(fake.log.map((l) => l.query.get("selectionType"))).toEqual(["B", "D", "P"]);
  });

  it("por número de título, sem período", async () => {
    fake.dados.parcelasPagar = [parcelaPagarFake(1), parcelaPagarFake(2), parcelaPagarFake(3)];
    const lote = await adapter().lerLancamentos("custo", { criterio: "titulo", titulos: ["10", "30", "999"] });
    expect(lote.parcelas.map((p) => p.documento)).toEqual([{ titulo: "10", parcela: "1" }, { titulo: "30", parcela: "3" }]);
    expect(fake.log[0]!.caminho).toBe("/bulk-data/v1/outcome/by-bills");
    expect(fake.log[0]!.query.get("billsIds")).toBe("10,30,999");
    expect(fake.log[0]!.query.get("startDate")).toBeNull();
  });

  it("contas a receber: recibos e saldos viram receitas", async () => {
    fake.dados.parcelasReceber = [parcelaReceberFake(9, { balanceAmount: 1000, billDate: "2026-03-31" })];
    const lote = await adapter().lerLancamentos("receita", competencia());
    expect(itens(lote).map((i) => [i.tipo, i.situacao, i.valorCentavos])).toEqual([
      ["receita", "realizado", 500_000],
      ["receita", "a_realizar", 100_000],
    ]);
    expect(fake.log[0]!.caminho).toBe("/bulk-data/v1/income");
    expect(fake.log[0]!.query.get("correctionIndexerId")).toBeNull(); // opcional no /income
  });

  it("parcela cancelada vem no lote sem lançamentos (para o saldo antigo ser retirado)", async () => {
    fake.dados.parcelasPagar = [parcelaPagarFake(1, { payments: [{ sequencialNumber: 1, operationTypeName: "Cancelamento", netAmount: 1000, paymentDate: "2026-03-18" }] })];
    const { parcelas } = await adapter().lerLancamentos("custo", competencia());
    expect(parcelas).toHaveLength(1);
    expect(parcelas[0]).toMatchObject({ documento: { titulo: "10", parcela: "1" }, itens: [], baixasFora: [{ tipo: "Cancelamento", conhecida: true }] });
  });

  it("parcela com dados inesperados é descartada com aviso; as demais seguem", async () => {
    fake.dados.parcelasPagar = [parcelaPagarFake(1), { billId: "texto-no-lugar-de-numero", installmentId: 2, billDate: "2026-03-05" }, parcelaPagarFake(3)];
    const lote = await adapter().lerLancamentos("custo", competencia());
    expect(lote.parcelas.map((p) => p.documento.titulo)).toEqual(["10", "30"]);
    expect(lote.descartadas).toHaveLength(1);
    expect(lote.descartadas[0]).toMatch(/posição 2.*descartada/);
  });

  it("repete em 429 (respeitando Retry-After) e em 500, termina com sucesso e conta cada tentativa", async () => {
    fake.dados.parcelasPagar = [parcelaPagarFake(1)];
    fake.falhas = { http429: 2, http500: 1, retryAfter: 0 };
    const contador = new ContadorChamadas();
    const lote = await adapter({ contador }).lerLancamentos("custo", competencia());
    expect(lote.parcelas).toHaveLength(1);
    expect(fake.chamadas.get("/bulk-data/v1/outcome")).toBe(4); // 2×429 + 1×500 + sucesso
    expect([contador.bulk, contador.rest]).toEqual([4, 0]);
  });

  it("limite diário atingido: a consulta nem é enviada", async () => {
    const a = adapter({ contador: new ContadorChamadas(5, 5) });
    await expect(a.lerLancamentos("custo", competencia())).rejects.toBeInstanceOf(ErroLimiteDiario);
    expect(fake.log).toHaveLength(0);
  });

  it("429 que não passa vira uma explicação sobre a cota do pacote", async () => {
    fake.falhas = { http429: 99, retryAfter: 0 };
    const erro = await adapter().lerLancamentos("custo", competencia()).catch((e) => e);
    expect(mensagemDeErro(erro)).toMatch(/cota diária do pacote contratado no Sienge/);
  });

  it("credenciais erradas no bulk interrompem com erro claro; sem indexador, explica o que falta", async () => {
    await expect(adapter({ senha: "x" }).lerLancamentos("custo", competencia())).rejects.toThrow(/recusou o usuário\/senha/);
    await expect(adapter({ indexadorCorrecaoId: undefined }).lerLancamentos("custo", competencia())).rejects.toThrow(/indexador de correção/);
  });

  it("o limitador BULK espaça as chamadas (20/min ⇒ ~3 s entre elas)", async () => {
    const bulk = new LimitadorTaxa(1, 600); // 600/min = 1 a cada 100 ms (para o teste ser rápido)
    const a = adapter({ limitadores: { rest: new LimitadorTaxa(100, 6000), bulk } });
    for (const criterio of ["competencia", "vencimento", "pagamento"] as const) await a.lerLancamentos("custo", { criterio, periodo: marco });
    const instantes = fake.log.map((l) => l.em);
    expect(instantes).toHaveLength(3);
    expect(instantes[2]! - instantes[0]!).toBeGreaterThanOrEqual(180);
  });
});

describe("orçamento e avanço", () => {
  const itens = [
    itemOrcamentoFake({ wbsCode: "01", workItemId: null, description: "Fundação", totalPrice: 9999 }),
    itemOrcamentoFake({ wbsCode: "01.001", workItemId: 1, totalPrice: 1000, scheduledPercentComplete: 50, percentComplete: 40, pricesByCategory: [{ category: "MATERIAL", totalPrice: 1000 }] }),
    itemOrcamentoFake({ wbsCode: "01.002", workItemId: 2, totalPrice: 3000, scheduledPercentComplete: 100, percentComplete: 80, pricesByCategory: [{ category: "LABOR", totalPrice: 3000 }] }),
    itemOrcamentoFake({ buildingId: 202, wbsCode: "01.001", workItemId: 1, totalPrice: 777, pricesByCategory: [{ category: "MATERIAL", totalPrice: 777 }] }),
  ];

  it("filtra por obra e traz o resumo por etapa × grupo e os itens", async () => {
    fake.dados.itensOrcamento = itens;
    const { orcamento, itens: linhas, avanco } = await adapter().lerPlanejamento("101", []);
    expect(orcamento.map((l) => [l.etapa?.codigo, l.grupo, l.valorCentavos])).toEqual([
      ["01", "mao_obra_direta", 300_000],
      ["01", "material", 100_000],
    ]);
    expect(orcamento[0]!.etapa?.nome).toBe("Fundação");
    expect(linhas.map((i) => [i.codigo, i.agrupador, i.valorCentavos, i.medidoBps])).toEqual([
      ["01", true, 999_900, null],
      ["01.001", false, 100_000, 4000],
      ["01.002", false, 300_000, 8000],
    ]);
    expect(avanco).toEqual([]);
    expect(fake.log).toHaveLength(1);
    expect(fake.log[0]!.query.get("buildingId")).toBe("101");
    expect(fake.log[0]!.query.get("dataDate")).toBeNull();
  });

  it("orçamento e avanço de hoje saem de uma consulta só", async () => {
    fake.dados.itensOrcamento = itens;
    const { orcamento, avanco } = await adapter().lerPlanejamento("101", ["2026-10"]);
    expect(orcamento).toHaveLength(2);
    expect(avanco).toEqual([{ obraOrigemId: "101", competencia: "2026-10-01", orcadoCentavos: 400_000, planejadoCentavos: 350_000, realizadoCentavos: 280_000 }]);
    expect(fake.log.map((l) => l.query.get("dataDate"))).toEqual(["2026-10-04"]); // o mês corrente é cortado em "hoje"
  });

  it("vários meses: uma consulta por fim de mês, resultado em ordem", async () => {
    fake.dados.itensOrcamento = itens;
    const { avanco } = await adapter().lerPlanejamento("101", ["2026-08", "2026-09", "2026-10"]);
    expect(avanco.map((a) => a.competencia)).toEqual(["2026-08-01", "2026-09-01", "2026-10-01"]);
    expect(fake.log.map((l) => l.query.get("dataDate"))).toEqual(["2026-10-04", "2026-09-30", "2026-08-31"]);
  });

  it("obra sem orçamento: tudo vazio e não gasta consultas com os outros meses", async () => {
    expect(await adapter().lerPlanejamento("999", ["2026-08", "2026-09"])).toEqual({ orcamento: [], itens: [], avanco: [] });
    expect(fake.log).toHaveLength(1);
  });
});
