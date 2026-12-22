import { and, eq, inArray, like } from "drizzle-orm";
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
import { createTenantFixture, type TenantFixture } from "@/test/fixtures";
import { getDb, getPool } from "@/server/db/client";
import { auditoria, avancoFisico, baixaSemPagamento, categoria, etapa, integracao, integracaoObra, lancamento, lancamentoApropriacao, obra, orcamento, orcamentoItem, sincronizacao } from "@/server/db/schema";
import { criptografar } from "./crypto";
import { LimitadorTaxa } from "./erp/rate-limit";
import { type AmbienteSync, executarSincronizacao } from "./sync";

let fx: TenantFixture;
let fake: FakeSienge;
let integracaoId: string;

const HOJE = "2026-03-15";

beforeAll(async () => {
  fx = await createTenantFixture();
  fake = await iniciarFakeSienge("demo");
});

afterAll(async () => {
  const db = getDb();
  await db.delete(auditoria).where(inArray(auditoria.empresaId, [fx.ids.empresaA, fx.ids.empresaB]));
  await db.delete(lancamento).where(inArray(lancamento.empresaId, [fx.ids.empresaA, fx.ids.empresaB]));
  await db.delete(integracao).where(inArray(integracao.empresaId, [fx.ids.empresaA, fx.ids.empresaB])); // cascata: vínculos e execuções
  await fx?.cleanup();
  await fake?.fechar();
  await getPool().end();
});

const amb = (extra: Partial<AmbienteSync> = {}): AmbienteSync => ({
  hoje: () => HOJE,
  ambiente: {
    permitirCustom: true,
    http: { baseBackoffMs: 1, maxBackoffMs: 5, timeoutMs: 5000 },
    limitadores: { rest: new LimitadorTaxa(10_000, 6_000_000), bulk: new LimitadorTaxa(10_000, 6_000_000) },
    hoje: () => HOJE,
  },
  ...extra,
});

/** Cria a integração (com credenciais criptografadas) apontando para o servidor falso. */
async function criarIntegracao(config: Record<string, unknown> = {}, credenciais: { usuario: string; senha: string } = CREDENCIAIS_FAKE) {
  const db = getDb();
  const id = crypto.randomUUID();
  await db.insert(integracao).values({
    id,
    empresaId: fx.ids.empresaA,
    erp: "sienge",
    nome: `Sienge ${id.slice(0, 6)}`,
    endereco: fake.url,
    credenciaisEnc: criptografar(JSON.stringify(credenciais), `integracao:${id}`).valor,
    status: "ativa",
    config: { indexadorCorrecaoId: 1, mesesReprocessar: 3, mesesFuturos: 6, sincronizarAvanco: false, ...config },
  });
  await db.insert(integracaoObra).values([
    { empresaId: fx.ids.empresaA, integracaoId: id, obraId: fx.obraId["A-1"], idOrigem: "101" },
    { empresaId: fx.ids.empresaA, integracaoId: id, obraId: fx.obraId["A-2"], idOrigem: "102" },
  ]);
  return id;
}

async function novaExecucao(id: string, gatilho: "manual" | "carga_historica" = "manual", tipo = "incremental") {
  const [s] = await getDb()
    .insert(sincronizacao)
    .values({ empresaId: fx.ids.empresaA, integracaoId: id, gatilho, escopo: { tipo } })
    .returning({ id: sincronizacao.id });
  return s!.id;
}

const rodar = async (id = integracaoId, extra: Partial<AmbienteSync> = {}) => {
  const execId = await novaExecucao(id);
  const r = await executarSincronizacao(execId, amb(extra));
  const [linha] = await getDb().select().from(sincronizacao).where(eq(sincronizacao.id, execId));
  return { r, linha: linha!, execId };
};

const doErp = (id = integracaoId) =>
  getDb().select().from(lancamento).where(and(eq(lancamento.integracaoId, id), eq(lancamento.origem, "erp")));

const logTexto = (l: { log: unknown }) => (l.log as { msg: string }[]).map((x) => x.msg).join("\n");

beforeEach(async () => {
  fake.dados = { empreendimentos: [], parcelasPagar: [], parcelasReceber: [], itensOrcamento: [] };
  fake.chamadas.clear();
  fake.log.length = 0;
  fake.falhas = {};
  fake.dados.empreendimentos = [empreendimento(101, "Obra Cem e Um"), empreendimento(102, "Obra Cem e Dois"), empreendimento(999, "Sem vínculo")];
  // Integração nova a cada teste: isolamento total.
  integracaoId = await criarIntegracao();
});

describe("sincronização de custos e receitas", () => {
  const cenario = () => {
    fake.dados.parcelasPagar = [
      // paga + saldo, rateada entre as duas obras vinculadas (60/40)
      parcelaPagarFake(1, {
        originalAmount: 10000, balanceAmount: 4000, billDate: "2026-02-10", dueDate: "2026-02-20",
        paymentsCategories: [
          { costCenterId: 101, financialCategoryId: "2.01", financialCategoryName: "Materiais de construção", financialCategoryRate: 60 },
          { costCenterId: 102, financialCategoryId: "2.01", financialCategoryName: "Materiais de construção", financialCategoryRate: 40 },
        ],
        payments: [{ sequencialNumber: 1, operationTypeName: "Pagamento", grossAmount: 6000, netAmount: 5900, paymentDate: "2026-02-18" }],
      }),
      // título de previsão, ainda em aberto
      parcelaPagarFake(2, { originalAmount: 3000, balanceAmount: 3000, payments: [], forecastDocument: "PREV-1", billDate: "2026-03-01", dueDate: "2026-04-30" }),
      // centro de custo sem vínculo no EVCO: ignorada
      parcelaPagarFake(3, { paymentsCategories: [{ costCenterId: 999, financialCategoryId: "9.99", financialCategoryName: "Outros", financialCategoryRate: 100 }] }),
      // devolução a sócio (classe fora da margem)
      parcelaPagarFake(4, {
        originalAmount: 700, balanceAmount: 0, billDate: "2026-03-05",
        paymentsCategories: [{ costCenterId: 101, financialCategoryId: "2.90", financialCategoryName: "Devolução de aporte a sócios", financialCategoryRate: 100 }],
        payments: [{ sequencialNumber: 1, operationTypeName: "Pagamento", grossAmount: 700, netAmount: 700, paymentDate: "2026-03-10" }],
      }),
    ];
    fake.dados.parcelasReceber = [
      parcelaReceberFake(10, { originalAmount: 50000, balanceAmount: 20000, billDate: "2026-02-28", receipts: [{ sequencialNumber: 1, operationTypeName: "Recebimento", grossAmount: 30000, netAmount: 30000, paymentDate: "2026-03-05" }] }),
      parcelaReceberFake(11, {
        originalAmount: 800, balanceAmount: 0, billDate: "2026-03-02",
        receiptsCategories: [{ costCenterId: 102, financialCategoryId: "1.50", financialCategoryName: "Aporte de capital", financialCategoryRate: 100 }],
        receipts: [{ sequencialNumber: 1, operationTypeName: "Recebimento", grossAmount: 800, netAmount: 800, paymentDate: "2026-03-06" }],
      }),
    ];
  };

  it("lê o ERP, mapeia obras/categorias/classes e grava com a origem certa", async () => {
    cenario();
    const { r, linha } = await rodar();
    expect(r).toMatchObject({ executada: true, status: "concluida" });
    expect(linha).toMatchObject({ status: "concluida", erros: 0 });
    expect(linha.iniciadaEm).not.toBeNull();
    expect(linha.finalizadaEm).not.toBeNull();

    const rows = await doErp();
    const por = (id: string) => rows.find((x) => x.idOrigem === id)!;

    // Parcela 1: realizado (líquido) + saldo, rateado 60/40 entre A-1 e A-2.
    expect(por("out:10/1:p1:101:2.01")).toMatchObject({ obraId: fx.obraId["A-1"], valorCentavos: 354_000, situacao: "realizado", dataLiquidacao: "2026-02-18", tipo: "custo", origem: "erp", empresaId: fx.ids.empresaA });
    expect(por("out:10/1:p1:102:2.01")).toMatchObject({ obraId: fx.obraId["A-2"], valorCentavos: 236_000 });
    expect(por("out:10/1:saldo:101:2.01")).toMatchObject({ valorCentavos: 240_000, situacao: "a_realizar", dataVencimento: "2026-02-20", isPrevisao: false });
    // Previsão.
    expect(por("out:20/2:saldo:101:2.01.01")).toMatchObject({ isPrevisao: true, situacao: "a_realizar", valorCentavos: 300_000 });
    // Sem vínculo: nada gravado.
    expect(rows.some((x) => x.idOrigem?.startsWith("out:30/3:"))).toBe(false);
    // Classes (fora da margem).
    expect(por("out:40/4:p1:101:2.90").classe).toBe("devolucao_socio");
    expect(por("inc:110/11:r1:102:1.50").classe).toBe("aporte");
    expect(por("inc:100/10:saldo:101:1.01.01")).toMatchObject({ tipo: "receita", situacao: "a_realizar", classe: "operacional", valorCentavos: 2_000_000 });

    // Categorias criadas a partir do plano financeiro, com o grupo sugerido.
    const cats = await getDb().select().from(categoria).where(and(eq(categoria.empresaId, fx.ids.empresaA), inArray(categoria.codigoOrigem, ["2.01", "2.01.01", "1.50", "1.01.01"])));
    expect(cats.find((c) => c.codigoOrigem === "2.01")).toMatchObject({ nome: "Materiais de construção", grupo: "material" });
    expect(cats.find((c) => c.codigoOrigem === "1.50")!.grupo).toBe("receita");

    // Log e contadores.
    const texto = logTexto(linha);
    expect(texto).toMatch(/Itens ignorados por centro de custo\/obra sem vínculo no EVCO: 999/);
    expect(texto).toMatch(/categoria\(s\) criada\(s\)/);
    expect(linha.lidos).toBe(6); // 4 pagar + 2 receber
    expect(linha.gravados).toBe(rows.length);

    // Nada vazou para outra empresa.
    expect(rows.every((x) => x.empresaId === fx.ids.empresaA)).toBe(true);
    const [integ] = await getDb().select().from(integracao).where(eq(integracao.id, integracaoId));
    expect(integ).toMatchObject({ status: "ativa", ultimoErro: null });
    expect(integ!.ultimaSyncEm).not.toBeNull();
    // A obra guarda quando foi lida: é o que empresa e cliente enxergam (a integração é só do administrador).
    const lidas = await getDb().select({ codigo: obra.codigo, em: obra.erpLidoEm }).from(obra).where(inArray(obra.id, fx.todasObras));
    expect(lidas.filter((o) => o.em !== null).map((o) => o.codigo).sort()).toEqual(["A-1", "A-2"]);
  });

  it("é idempotente: sincronizar de novo não duplica nem altera nada", async () => {
    cenario();
    await rodar();
    const total = (await doErp()).length;
    const segunda = await rodar();
    expect(segunda.r).toMatchObject({ status: "concluida", gravados: 0 });
    expect((await doErp()).length).toBe(total);
    expect(segunda.linha.ignorados).toBeGreaterThanOrEqual(total); // todos "sem mudança" (+ os de obra sem vínculo)
  });

  it("acompanha o ERP: pagamento quita o saldo (saldo some, baixa entra) e valores editados atualizam", async () => {
    cenario();
    await rodar();
    expect((await doErp()).some((x) => x.idOrigem === "out:20/2:saldo:101:2.01.01")).toBe(true);

    // A parcela 2 foi paga no ERP e a 1 teve o saldo reduzido.
    fake.dados.parcelasPagar[1] = parcelaPagarFake(2, { originalAmount: 3000, balanceAmount: 0, forecastDocument: "PREV-1", billDate: "2026-03-01", payments: [{ sequencialNumber: 1, operationTypeName: "Pagamento", netAmount: 3000, grossAmount: 3000, paymentDate: "2026-03-12" }] });
    (fake.dados.parcelasPagar[0] as { balanceAmount: number }).balanceAmount = 1000;
    const { linha } = await rodar();

    const rows = await doErp();
    expect(rows.some((x) => x.idOrigem === "out:20/2:saldo:101:2.01.01")).toBe(false); // saldo removido
    expect(rows.find((x) => x.idOrigem === "out:20/2:p1:101:2.01.01")).toMatchObject({ situacao: "realizado", valorCentavos: 300_000, dataLiquidacao: "2026-03-12" });
    expect(rows.find((x) => x.idOrigem === "out:10/1:saldo:101:2.01")!.valorCentavos).toBe(60_000); // 1000 × 60%
    expect(logTexto(linha)).toMatch(/removido\(s\) porque mudaram no ERP/);
  });

  it("parcela excluída no ERP é removida; a varredura só mexe em obras vinculadas", async () => {
    cenario();
    await rodar();
    // Um lançamento de ERP de obra NÃO vinculada (histórico) não pode ser tocado.
    const [historico] = await getDb().insert(lancamento).values({
      empresaId: fx.ids.empresaB, obraId: fx.obraId["B-1"], categoriaId: fx.categoriaId.B, tipo: "custo",
      valorCentavos: 100, dataCompetencia: "2026-02-01", origem: "erp", integracaoId: null, idOrigem: "out:7770/777:p1:1:x",
    }).returning({ id: lancamento.id });

    fake.dados.parcelasPagar = fake.dados.parcelasPagar.filter((p) => p.installmentId !== 4);
    await rodar();
    expect((await doErp()).some((x) => x.idOrigem?.startsWith("out:40/4:"))).toBe(false);
    expect((await getDb().select().from(lancamento).where(eq(lancamento.id, historico!.id))).length).toBe(1);
  });

  it("não apaga em massa: remoção grande demais é tratada como falha parcial do ERP", async () => {
    fake.dados.parcelasPagar = Array.from({ length: 40 }, (_, i) => parcelaPagarFake(1000 + i, { billDate: "2026-02-10", originalAmount: 100 + i, balanceAmount: 0 }));
    await rodar();
    const antes = (await doErp()).length;
    expect(antes).toBe(40);

    fake.dados.parcelasPagar = fake.dados.parcelasPagar.slice(0, 5); // "sumiram" 35 de 40
    const { r, linha } = await rodar();
    expect((await doErp()).length).toBe(antes); // nada foi apagado
    expect(r).toMatchObject({ status: "concluida_com_erros" });
    expect(logTexto(linha)).toMatch(/BLOQUEADA/);
  });

  it("período que o ERP devolve vazio (404) NÃO apaga o que já existe", async () => {
    fake.dados.parcelasPagar = [parcelaPagarFake(1, { billDate: "2026-02-10" }), parcelaPagarFake(2, { billDate: "2026-02-11" })];
    await rodar();
    expect((await doErp()).length).toBe(2);
    fake.dados.parcelasPagar = []; // o Sienge responde 404 para fevereiro
    await rodar();
    expect((await doErp()).length).toBe(2);
  });

  const consultas = (caminho = "/bulk-data/v1/outcome") =>
    fake.log.filter((l) => l.caminho === caminho).map((l) => `${l.query.get("selectionType")} ${l.query.get("startDate")} ${l.query.get("endDate")}`);

  it("só consulta a janela configurada (incremental: poucos meses atrás + meses futuros), nas três datas", async () => {
    await rodar();
    const esperadas = [
      "B 2025-12-01 2026-05-31", // 3 meses antes de março/2026
      "B 2026-06-01 2026-09-30", // 6 meses à frente
      "D 2025-12-01 2026-05-31",
      "D 2026-06-01 2026-09-30",
      "P 2025-12-01 2026-03-15", // pagamento só existe até hoje
    ];
    expect(consultas()).toEqual(esperadas);
    expect(consultas("/bulk-data/v1/income")).toEqual(esperadas);
  });

  it("carga histórica usa a janela longa", async () => {
    const execId = await novaExecucao(integracaoId, "carga_historica", "historica");
    await executarSincronizacao(execId, amb());
    expect(consultas()[0]).toBe("B 2024-03-01 2024-08-31"); // 24 meses atrás
    expect(consultas()).toHaveLength(6 + 6 + 5); // 31 meses em blocos de 6, duas vezes, mais 25 meses de pagamento
  });

  it("sobrevive a 429 e 500 do ERP (retry com backoff) e conclui", async () => {
    fake.dados.parcelasPagar = [parcelaPagarFake(1, { billDate: "2026-02-10" })];
    fake.falhas = { http429: 2, http500: 2, retryAfter: 0 }; // 4 falhas seguidas < 5 tentativas
    const { r } = await rodar();
    expect(r).toMatchObject({ status: "concluida" });
    expect((await doErp()).length).toBe(1);
  });

  it("adota categoria existente de mesmo nome (sem código de ERP) e não duplica", async () => {
    const [existente] = await getDb().insert(categoria).values({ empresaId: fx.ids.empresaA, nome: "Cimento Especial Adotado", grupo: "material" }).returning({ id: categoria.id });
    fake.dados.parcelasPagar = [
      parcelaPagarFake(1, { billDate: "2026-02-10", paymentsCategories: [{ costCenterId: 101, financialCategoryId: "8.88", financialCategoryName: "Cimento Especial Adotado", financialCategoryRate: 100 }] }),
    ];
    await rodar();
    const cats = await getDb().select().from(categoria).where(and(eq(categoria.empresaId, fx.ids.empresaA), eq(categoria.codigoOrigem, "8.88")));
    expect(cats).toHaveLength(1);
    expect(cats[0]!.id).toBe(existente!.id); // adotada: ganhou o código do ERP, sem criar outra
  });

  it("nome igual com código de ERP diferente: cria outra categoria com o código no nome", async () => {
    await getDb().insert(categoria).values({ empresaId: fx.ids.empresaA, nome: "Aço Conflitante", grupo: "material", codigoOrigem: "5.55" });
    fake.dados.parcelasPagar = [
      parcelaPagarFake(1, { billDate: "2026-02-10", paymentsCategories: [{ costCenterId: 101, financialCategoryId: "5.56", financialCategoryName: "Aço Conflitante", financialCategoryRate: 100 }] }),
    ];
    await rodar();
    const [nova] = await getDb().select().from(categoria).where(and(eq(categoria.empresaId, fx.ids.empresaA), eq(categoria.codigoOrigem, "5.56")));
    expect(nova!.nome).toBe("Aço Conflitante (5.56)");
  });

  it("com a criação automática desligada, categorias novas do ERP não são criadas (usa a do grupo)", async () => {
    const id2 = await criarIntegracao({ criarCategoriasAutomaticamente: false });
    fake.dados.parcelasPagar = [
      parcelaPagarFake(5, { billDate: "2026-02-10", paymentsCategories: [{ costCenterId: 101, financialCategoryId: "7.77", financialCategoryName: "Novidade do ERP", financialCategoryRate: 100 }] }),
    ];
    await rodar(id2);
    const [semCriar] = await getDb().select().from(categoria).where(and(eq(categoria.empresaId, fx.ids.empresaA), eq(categoria.codigoOrigem, "7.77")));
    expect(semCriar).toBeUndefined();
    expect((await doErp(id2)).length).toBe(1);
  });
});

describe("parcelas fora da competência lida", () => {
  const antiga = (extra: Record<string, unknown> = {}) => parcelaPagarFake(50, { billDate: "2025-06-10", dueDate: "2025-07-10", originalAmount: 900, balanceAmount: 900, payments: [], ...extra });
  const pagamento = (n: number, valor: number, data: string) => ({ sequencialNumber: n, operationTypeName: "Pagamento", grossAmount: valor, netAmount: valor, paymentDate: data });
  const resumo = async () => (await doErp()).map((l) => [l.idOrigem!.split(":")[2], l.situacao, l.valorCentavos, l.dataLiquidacao]).sort();

  it("conta de meses atrás paga hoje: entra o pagamento e o saldo antigo sai", async () => {
    // A carga histórica trouxe a conta em aberto.
    fake.dados.parcelasPagar = [antiga()];
    await executarSincronizacao(await novaExecucao(integracaoId, "carga_historica", "historica"), amb());
    expect(await resumo()).toEqual([["saldo", "a_realizar", 90_000, null]]);

    // Paga agora: a competência (jun/2025) está fora da janela do dia a dia.
    fake.dados.parcelasPagar = [antiga({ balanceAmount: 0, payments: [pagamento(1, 900, "2026-03-10")] })];
    const { r } = await rodar();
    expect(r).toMatchObject({ status: "concluida" });
    expect(await resumo()).toEqual([["p1", "realizado", 90_000, "2026-03-10"]]);
  });

  it("se o ERP só devolver as baixas do período, as antigas continuam gravadas", async () => {
    fake.dados.parcelasPagar = [antiga({ balanceAmount: 600, payments: [pagamento(1, 300, "2025-08-05")] })];
    await executarSincronizacao(await novaExecucao(integracaoId, "carga_historica", "historica"), amb());

    fake.dados.baixasSoDoPeriodo = true;
    fake.dados.parcelasPagar = [antiga({ balanceAmount: 100, payments: [pagamento(1, 300, "2025-08-05"), pagamento(2, 500, "2026-03-10")] })];
    await rodar();
    expect(await resumo()).toEqual([
      ["p1", "realizado", 30_000, "2025-08-05"],
      ["p2", "realizado", 50_000, "2026-03-10"],
      ["saldo", "a_realizar", 10_000, null],
    ]);

    // Baixa estornada dentro do período: some; a antiga fica.
    fake.dados.parcelasPagar = [antiga({ balanceAmount: 500, payments: [pagamento(1, 300, "2025-08-05"), pagamento(3, 100, "2026-03-11")] })];
    await rodar();
    expect((await resumo()).map((l) => l[0])).toEqual(["p1", "p3", "saldo"]);
  });

  it("parcela longa que só vence agora aparece pelo vencimento", async () => {
    fake.dados.parcelasPagar = [antiga({ dueDate: "2026-04-10" })];
    await rodar();
    expect(await resumo()).toEqual([["saldo", "a_realizar", 90_000, null]]);
  });

  it("mudou a competência no ERP para fora da janela: o título é conferido e a conta não é apagada", async () => {
    const conta = { originalAmount: 900, balanceAmount: 900, payments: [], dueDate: "2027-05-10" };
    fake.dados.parcelasPagar = [parcelaPagarFake(50, { ...conta, billDate: "2026-02-10" }), parcelaPagarFake(51, { billDate: "2026-02-11" })];
    await rodar();
    fake.dados.parcelasPagar[0] = parcelaPagarFake(50, { ...conta, billDate: "2027-05-01" });
    fake.chamadas.clear();
    await rodar();
    const linha = (await doErp()).find((l) => l.titulo === "500")!;
    expect(linha).toMatchObject({ dataCompetencia: "2027-05-01", valorCentavos: 90_000 });
    expect(fake.chamadas.get("/bulk-data/v1/outcome/by-bills")).toBe(1);
  });
});

describe("tipos de baixa", () => {
  const foraDaSoma = async () =>
    (await getDb().select().from(baixaSemPagamento).where(eq(baixaSemPagamento.integracaoId, integracaoId)))
      .map((b) => [b.idOrigem, b.obraId === fx.obraId["A-1"] ? "A-1" : "A-2", b.tipoBaixa, b.dataBaixa, b.valorCentavos])
      .sort();

  it("cancelamento tira a conta do a pagar sem virar pagamento, e o diário explica", async () => {
    fake.dados.parcelasPagar = [parcelaPagarFake(60, { billDate: "2026-02-10", balanceAmount: 1000, payments: [] })];
    await rodar();
    expect(await doErp()).toHaveLength(1);

    fake.dados.parcelasPagar = [parcelaPagarFake(60, { billDate: "2026-02-10", balanceAmount: 0, payments: [{ sequencialNumber: 1, operationTypeName: "Cancelamento", netAmount: 1000, paymentDate: "2026-03-01" }] })];
    const { linha } = await rodar();
    expect(await doErp()).toEqual([]);
    expect(linha.status).toBe("concluida");
    expect(logTexto(linha)).toMatch(/fora do valor pago: Cancelamento \(1, R\$\s1\.000,00\)/);
    // Fica guardado à parte, para a tela de contas pagas explicar a diferença.
    expect(await foraDaSoma()).toEqual([["out:600/60:p1:101", "A-1", "Cancelamento", "2026-03-01", 100_000]]);

    // Cancelamento desfeito no ERP: a conta volta e a anotação sai.
    fake.dados.parcelasPagar = [parcelaPagarFake(60, { billDate: "2026-02-10", balanceAmount: 1000, payments: [] })];
    await rodar();
    expect(await doErp()).toHaveLength(1);
    expect(await foraDaSoma()).toEqual([]);
  });

  it("baixa sem pagamento é dividida entre as obras; a de obra sem vínculo fica de fora", async () => {
    fake.dados.parcelasPagar = [
      parcelaPagarFake(62, {
        billDate: "2026-02-10",
        balanceAmount: 0,
        paymentsCategories: [
          { costCenterId: 101, financialCategoryId: "2.01", financialCategoryName: "Materiais", financialCategoryRate: 50 },
          { costCenterId: 102, financialCategoryId: "2.01", financialCategoryName: "Materiais", financialCategoryRate: 30 },
          { costCenterId: 999, financialCategoryId: "2.01", financialCategoryName: "Materiais", financialCategoryRate: 20 },
        ],
        payments: [{ sequencialNumber: 4, operationTypeName: "Substituição", netAmount: 1000, paymentDate: "2026-02-20" }],
      }),
    ];
    await rodar();
    expect(await foraDaSoma()).toEqual([
      ["out:620/62:p4:101", "A-1", "Substituição", "2026-02-20", 50_000],
      ["out:620/62:p4:102", "A-2", "Substituição", "2026-02-20", 30_000],
    ]);
  });

  it("tipo desconhecido não conta e pede a decisão do administrador; configurado, passa a contar", async () => {
    fake.dados.parcelasPagar = [parcelaPagarFake(61, { billDate: "2026-02-10", payments: [{ sequencialNumber: 1, operationTypeName: "Encontro de contas", netAmount: 1000, paymentDate: "2026-02-15" }] })];
    const { linha } = await rodar();
    expect(await doErp()).toEqual([]);
    expect(linha.status).toBe("concluida_com_erros");
    expect(logTexto(linha)).toMatch(/Tipo de baixa não reconhecido, NÃO contado como pago: "Encontro de contas"/);

    await getDb().update(integracao).set({ config: { indexadorCorrecaoId: 1, sincronizarAvanco: false, tiposBaixaPagos: ["Encontro de contas"] } }).where(eq(integracao.id, integracaoId));
    expect(await foraDaSoma()).toHaveLength(1);
    await rodar();
    expect((await doErp())[0]).toMatchObject({ valorCentavos: 100_000, tipoBaixa: "Encontro de contas", movimentaCaixa: true, titulo: "610", parcela: "61" });
    expect(await foraDaSoma()).toEqual([]);
  });
});

describe("apropriação ao orçamento (unidade, item e percentual)", () => {
  const apropriadas = async () =>
    (
      await getDb()
        .select({ id: lancamento.idOrigem, obraId: lancamentoApropriacao.obraId, unidade: lancamentoApropriacao.unidadeCodigo, item: lancamentoApropriacao.itemCodigo, bps: lancamentoApropriacao.percentualBps, valor: lancamentoApropriacao.valorCentavos })
        .from(lancamentoApropriacao)
        .innerJoin(lancamento, eq(lancamento.id, lancamentoApropriacao.lancamentoId))
        .where(eq(lancamento.integracaoId, integracaoId))
    )
      .map((a) => [a.id!.split(":").slice(1, 4).join(":"), a.unidade, a.item, a.bps, a.valor])
      .sort((a, b) => String(a).localeCompare(String(b)));

  const conta = (buildingsCosts: unknown) =>
    parcelaPagarFake(70, {
      billDate: "2026-02-10", originalAmount: 1000, balanceAmount: 400,
      paymentsCategories: [
        { costCenterId: 101, financialCategoryId: "2.01", financialCategoryName: "Material", financialCategoryRate: 75 },
        { costCenterId: 102, financialCategoryId: "2.01", financialCategoryName: "Material", financialCategoryRate: 25 },
      ],
      payments: [{ sequencialNumber: 1, operationTypeName: "Pagamento", grossAmount: 600, netAmount: 600, paymentDate: "2026-02-18" }],
      buildingsCosts,
    });

  it("cada obra fica com as fatias dela, no pago e no saldo, e a soma bate com o lançamento", async () => {
    fake.dados.parcelasPagar = [
      conta([
        { buildingId: 101, buildingUnitId: 1, buildingUnitName: "Torre A", costEstimationSheetId: "11", costEstimationSheetName: "Concreto", rate: 50 },
        { buildingId: 101, buildingUnitId: 2, buildingUnitName: "Torre B", costEstimationSheetId: "11", costEstimationSheetName: "Concreto", rate: 25 },
        { buildingId: 102, buildingUnitId: 1, buildingUnitName: "Única", costEstimationSheetId: "30", costEstimationSheetName: "Aço", rate: 25 },
      ]),
    ];
    const { linha } = await rodar();
    expect(await apropriadas()).toEqual([
      ["700/70:p1:101", "101/1", "11", 5000, 30_000],
      ["700/70:p1:101", "101/2", "11", 2500, 15_000],
      ["700/70:p1:102", "102/1", "30", 2500, 15_000],
      ["700/70:saldo:101", "101/1", "11", 5000, 20_000],
      ["700/70:saldo:101", "101/2", "11", 2500, 10_000],
      ["700/70:saldo:102", "102/1", "30", 2500, 10_000],
    ]);
    expect(logTexto(linha)).not.toMatch(/distorção/);

    // De novo: nada muda.
    expect(logTexto((await rodar()).linha)).not.toMatch(/apropriação\(ões\) a unidade/);
  });

  it("apropriação refeita no ERP substitui a anterior; retirada, vira distorção", async () => {
    fake.dados.parcelasPagar = [conta([{ buildingId: 101, costEstimationSheetId: "11", rate: 75 }, { buildingId: 102, costEstimationSheetId: "30", rate: 25 }])];
    await rodar();
    fake.dados.parcelasPagar = [conta([{ buildingId: 101, costEstimationSheetId: "12", rate: 75 }, { buildingId: 102, costEstimationSheetId: "30", rate: 25 }])];
    await rodar();
    expect((await apropriadas()).map((a) => a[2])).toEqual(["12", "30", "12", "30"]);

    fake.dados.parcelasPagar = [conta([])];
    const { linha } = await rodar();
    expect(await apropriadas()).toEqual([]);
    expect(await doErp()).toHaveLength(4); // o custo continua, só ficou sem item
    expect(logTexto(linha)).toMatch(/1 parcela\(s\) de custo sem apropriação ao orçamento/);
  });

  it("avisa quando a apropriação está em obra do ERP sem vínculo", async () => {
    fake.dados.parcelasPagar = [conta([{ buildingId: 555, costEstimationSheetId: "1", rate: 100 }])];
    const { linha } = await rodar();
    expect(await apropriadas()).toEqual([]);
    expect(logTexto(linha)).toMatch(/orçamento de obra do ERP sem vínculo no EVCO: 555 \(1\)/);
  });
});

describe("cota diária de consultas", () => {
  // A cota soma as integrações do mesmo endereço; as barras no fim (ignoradas pelo cliente) isolam cada teste.
  let n = 0;
  let endereco = "";
  beforeEach(() => {
    endereco = `${fake.url}${"/".repeat(++n)}`;
  });
  const bulk = () => fake.log.filter((l) => l.caminho.startsWith("/bulk-data"));
  const configurar = (extra: Record<string, unknown>) =>
    getDb().update(integracao).set({ endereco, config: { indexadorCorrecaoId: 1, mesesReprocessar: 3, mesesFuturos: 6, mesesPorConsulta: 12, sincronizarAvanco: false, ...extra } }).where(eq(integracao.id, integracaoId));
  const cenario = () => {
    fake.dados.parcelasPagar = [parcelaPagarFake(1, { billDate: "2026-02-10" })];
    fake.dados.parcelasReceber = [parcelaReceberFake(2, { billDate: "2026-02-10" })];
  };

  it("registra quantas consultas cada execução gastou", async () => {
    cenario();
    await configurar({ sincronizarOrcamento: false });
    const { linha } = await rodar();
    // BULK: 3 datas × (pagar + receber). REST, por obra: 2 de pedidos, 1 de contratos e 2 de solicitações.
    expect(linha).toMatchObject({ chamadasBulk: 6, chamadasRest: 10 });
    expect(logTexto(linha)).toMatch(/6 consulta\(s\) BULK e 10 REST/);
  });

  it("ao atingir o limite, para sem perder o que leu; a próxima continua de onde parou", async () => {
    cenario();
    await configurar({ sincronizarOrcamento: false, limiteBulkDia: 4 });
    const primeira = await rodar();
    expect(primeira.linha).toMatchObject({ status: "concluida_com_erros", chamadasBulk: 4 });
    expect(primeira.linha.escopo).toMatchObject({ tipo: "incremental", interrompida: true });
    expect(logTexto(primeira.linha)).toMatch(/Limite diário.*4.*continua na próxima/);
    expect((await doErp()).map((l) => l.tipo).sort()).toEqual(["custo", "receita"]); // 3 de custo + a 1ª de receita
    const [integ] = await getDb().select().from(integracao).where(eq(integracao.id, integracaoId));
    expect(integ).toMatchObject({ status: "ativa", ultimoErro: null });

    // Ainda hoje: a cota já foi gasta, nenhuma consulta nova sai.
    fake.log.length = 0;
    expect((await rodar()).linha).toMatchObject({ chamadasBulk: 0 });
    expect(fake.log).toHaveLength(0);

    // Limite aumentado (ou dia seguinte): só o que faltava.
    await configurar({ sincronizarOrcamento: false, limiteBulkDia: 100 });
    const ultima = await rodar();
    expect(ultima.linha).toMatchObject({ status: "concluida", chamadasBulk: 2 });
    expect(logTexto(ultima.linha)).toMatch(/Continuando a sincronização anterior.*4 consulta/);
    expect(bulk().map((l) => `${l.caminho.split("/").pop()} ${l.query.get("selectionType")}`)).toEqual(["income D", "income P"]);

    // Terminou: a seguinte lê tudo de novo.
    expect((await rodar()).linha).toMatchObject({ chamadasBulk: 6 });
  });

  it("a cota é do cliente no ERP: outra integração do mesmo endereço conta junto", async () => {
    cenario();
    await configurar({ sincronizarOrcamento: false });
    await rodar(); // 6 consultas
    const outra = await criarIntegracao({ sincronizarOrcamento: false, mesesPorConsulta: 12, limiteBulkDia: 7 });
    await getDb().update(integracao).set({ endereco: endereco.toUpperCase().replace("HTTP", "http").replace("DEMO", "demo") }).where(eq(integracao.id, outra));
    const { linha } = await rodar(outra);
    expect(linha).toMatchObject({ status: "concluida_com_erros", chamadasBulk: 1 }); // 6 + 1 = 7
  });

  it("429 persistente do ERP também para sem marcar a integração com erro", async () => {
    cenario();
    fake.falhas = { http429: 99, retryAfter: 0 };
    const { r, linha } = await rodar();
    expect(r).toMatchObject({ status: "concluida_com_erros" });
    expect(logTexto(linha)).toMatch(/cota diária do pacote contratado/);
    const [integ] = await getDb().select().from(integracao).where(eq(integracao.id, integracaoId));
    expect(integ!.status).toBe("ativa");
  });

  it("no automático, orçamento e avanço são lidos uma vez por dia; no botão, sempre", async () => {
    await configurar({ sincronizarOrcamento: true });
    const hojeReal = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    const itens = "/bulk-data/v1/building-cost-estimation-items";
    const vezes = async (gatilho: "agendada" | "manual") => {
      fake.chamadas.clear();
      const [s] = await getDb().insert(sincronizacao).values({ empresaId: fx.ids.empresaA, integracaoId, gatilho, escopo: { tipo: "incremental" } }).returning({ id: sincronizacao.id });
      await executarSincronizacao(s!.id, { ...amb(), hoje: hojeReal });
      return fake.chamadas.get(itens) ?? 0;
    };
    expect(await vezes("agendada")).toBe(2); // uma por obra vinculada
    expect(await vezes("agendada")).toBe(0);
    expect(await vezes("manual")).toBe(2);
  });
});

describe("falhas", () => {
  it("credenciais recusadas: falha com mensagem clara, integração marcada com erro, nada gravado", async () => {
    const id = await criarIntegracao({}, { usuario: "api-teste", senha: "errada" });
    const { r, linha } = await rodar(id);
    expect(r).toMatchObject({ executada: true, status: "falhou" });
    expect(linha.status).toBe("falhou");
    expect(logTexto(linha)).toMatch(/recusou o usuário\/senha/);
    const [integ] = await getDb().select().from(integracao).where(eq(integracao.id, id));
    expect(integ).toMatchObject({ status: "erro" });
    expect(integ!.ultimoErro).toMatch(/recusou/);
    expect((await doErp(id)).length).toBe(0);
  });

  it("depois de corrigir a causa, a próxima sincronização volta ao normal", async () => {
    fake.dados.parcelasPagar = [parcelaPagarFake(1, { billDate: "2026-02-10" })];
    await getDb().update(integracao).set({ status: "erro", ultimoErro: "falha antiga" }).where(eq(integracao.id, integracaoId));
    const { r } = await rodar();
    expect(r).toMatchObject({ status: "concluida" });
    const [integ] = await getDb().select().from(integracao).where(eq(integracao.id, integracaoId));
    expect(integ).toMatchObject({ status: "ativa", ultimoErro: null });
  });

  it("sem obras vinculadas: falha explicando o que fazer", async () => {
    await getDb().delete(integracaoObra).where(eq(integracaoObra.integracaoId, integracaoId));
    const { linha } = await rodar();
    expect(linha.status).toBe("falhou");
    expect(logTexto(linha)).toMatch(/Vincule as obras/);
  });

  it("ERP fora do ar: falha de rede legível (não estoura exceção)", async () => {
    await getDb().update(integracao).set({ endereco: "http://127.0.0.1:1/demo" }).where(eq(integracao.id, integracaoId));
    const { linha } = await rodar(integracaoId, { ambiente: { ...amb().ambiente, http: { baseBackoffMs: 1, maxBackoffMs: 2, maxTentativas: 2, timeoutMs: 500 } } });
    expect(linha.status).toBe("falhou");
    expect(logTexto(linha)).toMatch(/Não foi possível conectar/);
  });

  it("credencial adulterada no banco não abre (e não vaza detalhes)", async () => {
    await getDb().update(integracao).set({ credenciaisEnc: "v1.AAAA.BBBB.CCCC" }).where(eq(integracao.id, integracaoId));
    const { linha } = await rodar();
    expect(linha.status).toBe("falhou");
    expect(logTexto(linha)).toMatch(/descriptografar/);
  });

  it("UAU e Lumia: a sincronização falha com 'aguardando a documentação'", async () => {
    await getDb().update(integracao).set({ erp: "lumia" }).where(eq(integracao.id, integracaoId));
    const { linha } = await rodar();
    expect(linha.status).toBe("falhou");
    expect(logTexto(linha)).toMatch(/aguardando a documentação/i);
  });
});

describe("reserva da execução", () => {
  it("execução concorrente da mesma linha: só uma roda", async () => {
    fake.dados.parcelasPagar = [parcelaPagarFake(1, { billDate: "2026-02-10" })];
    const execId = await novaExecucao(integracaoId);
    const [a, b] = await Promise.all([executarSincronizacao(execId, amb()), executarSincronizacao(execId, amb())]);
    expect([a.executada, b.executada].sort()).toEqual([false, true]);
    expect((await doErp()).length).toBe(1);
  });

  it("linha já concluída não executa de novo", async () => {
    const { execId } = await rodar();
    const de_novo = await executarSincronizacao(execId, amb());
    expect(de_novo).toMatchObject({ executada: false });
  });

  it("não deixa duas sincronizações da MESMA integração rodarem juntas", async () => {
    // Uma execução recém-iniciada (em andamento).
    await getDb().insert(sincronizacao).values({ empresaId: fx.ids.empresaA, integracaoId, gatilho: "agendada", status: "executando", iniciadaEm: new Date() });
    const { linha } = await rodar();
    expect(linha.status).toBe("falhou");
    expect(logTexto(linha)).toMatch(/outra sincronização desta integração em andamento/);
  });

  it("execução presa há muito tempo é reassumida", async () => {
    const [presa] = await getDb().insert(sincronizacao).values({
      empresaId: fx.ids.empresaA, integracaoId, gatilho: "agendada", status: "executando", iniciadaEm: new Date(Date.now() - 2 * 3_600_000),
    }).returning({ id: sincronizacao.id });
    const r = await executarSincronizacao(presa!.id, amb());
    expect(r).toMatchObject({ executada: true, status: "concluida" });
  });
});

describe("orçamento e avanço físico", () => {
  const itens = () => [
    itemOrcamentoFake({ wbsCode: "01", workItemId: null, description: "Fundação", totalPrice: 999 }),
    itemOrcamentoFake({ wbsCode: "01.001", workItemId: 1, totalPrice: 1000, scheduledPercentComplete: 50, percentComplete: 40, pricesByCategory: [{ category: "MATERIAL", totalPrice: 600 }, { category: "LABOR", totalPrice: 400 }] }),
    itemOrcamentoFake({ wbsCode: "01.002", workItemId: 2, totalPrice: 3000, scheduledPercentComplete: 100, percentComplete: 80, pricesByCategory: [{ category: "EQUIPMENT", totalPrice: 3000 }] }),
  ];

  // Só as linhas desta integração (outras integrações/testes podem ter orçamento na mesma obra).
  const orcamentoDaObra = (obraId: string) =>
    getDb().select().from(orcamento).where(and(eq(orcamento.obraId, obraId), eq(orcamento.origem, "erp"), like(orcamento.idOrigem, `${integracaoId}:%`)));

  it("grava o orçamento por etapa × grupo, cria a etapa e é idempotente", async () => {
    fake.dados.itensOrcamento = itens();
    await getDb().update(integracao).set({ config: { indexadorCorrecaoId: 1, sincronizarAvanco: false } }).where(eq(integracao.id, integracaoId));
    const { linha } = await rodar();
    expect(linha.status).toBe("concluida");

    const rows = await orcamentoDaObra(fx.obraId["A-1"]);
    expect(rows.map((r) => r.valorPrevistoCentavos).sort((a, b) => a - b)).toEqual([40_000, 60_000, 300_000]);
    expect(rows.every((r) => r.vigente && r.versao === 1 && r.origem === "erp")).toBe(true);
    expect(rows.every((r) => r.idOrigem!.startsWith(`${integracaoId}:bud:101:v1:01:`))).toBe(true);

    const [e] = await getDb().select().from(etapa).where(and(eq(etapa.obraId, fx.obraId["A-1"]), eq(etapa.codigo, "01")));
    expect(e!.nome).toBe("Fundação");
    expect((await orcamentoDaObra(fx.obraId["A-2"])).length).toBe(0); // obra 102 não tem orçamento no ERP

    const de_novo = await rodar();
    expect((await orcamentoDaObra(fx.obraId["A-1"])).length).toBe(3);
    expect(de_novo.r).toMatchObject({ status: "concluida", gravados: 0 });
  });

  it("nova versão do orçamento aposenta a anterior (só a vigente conta)", async () => {
    fake.dados.itensOrcamento = itens();
    await rodar();
    // Versão 2 com valores novos.
    fake.dados.itensOrcamento = itens().map((item) => {
      const i = item as Record<string, unknown>;
      return { ...i, versionNumber: 2, totalPrice: (i.totalPrice as number) * 2, pricesByCategory: (i.pricesByCategory as { category: string; totalPrice: number }[] | undefined)?.map((p) => ({ ...p, totalPrice: p.totalPrice * 2 })) };
    });
    await rodar();

    const rows = await orcamentoDaObra(fx.obraId["A-1"]);
    expect(rows.filter((r) => r.versao === 1).every((r) => !r.vigente)).toBe(true);
    expect(rows.filter((r) => r.versao === 2).every((r) => r.vigente)).toBe(true);
    const vigente = rows.filter((r) => r.vigente).reduce((s, r) => s + r.valorPrevistoCentavos, 0);
    expect(vigente).toBe(800_000); // (1000 + 3000) × 2 reais
  });

  it("guarda os itens do orçamento com unidade, quantidade e % medido", async () => {
    fake.dados.itensOrcamento = itens().map((i, n) => ({ ...i, id: n + 1, buildingUnitId: 1, buildingUnitName: "Torre A", unitOfMeasure: "m3", quantity: 10.5 }));
    await rodar();
    const guardados = () => getDb().select().from(orcamentoItem).where(like(orcamentoItem.idOrigem, `${integracaoId}:%`)).orderBy(orcamentoItem.codigo);
    const rows = await guardados();
    expect(rows.every((r) => r.obraId === fx.obraId["A-1"] && r.vigente && r.origem === "erp")).toBe(true);
    expect(rows.map((r) => [r.codigo, r.agrupador, r.unidadeCodigo, r.itemOrigem, r.quantidade, r.valorOrcadoCentavos, r.planejadoBps, r.medidoBps])).toEqual([
      ["01", true, "101/1", "1", 10.5, 99_900, null, null],
      ["01.001", false, "101/1", "2", 10.5, 100_000, 5000, 4000],
      ["01.002", false, "101/1", "3", 10.5, 300_000, 10_000, 8000],
    ]);

    // Item retirado do orçamento no ERP sai daqui também.
    fake.dados.itensOrcamento = fake.dados.itensOrcamento.slice(0, 2);
    await rodar();
    expect((await guardados()).map((r) => r.codigo)).toEqual(["01", "01.001"]);
  });

  const avancoDe = async (obraId: string) =>
    (await getDb().select().from(avancoFisico).where(eq(avancoFisico.obraId, obraId))).map((r) => [r.tipo, r.versao, r.competencia, r.pctMesBps, r.pctAcumBps]).sort((a, b) => String(a).localeCompare(String(b)));

  it("avanço físico: a carga histórica traz os meses; no dia a dia, só o mês corrente", async () => {
    await getDb().delete(avancoFisico).where(eq(avancoFisico.obraId, fx.obraId["A-1"]));
    fake.dados.itensOrcamento = itens();
    await getDb().update(integracao).set({ config: { indexadorCorrecaoId: 1, sincronizarOrcamento: false, sincronizarAvanco: true, mesesAvanco: 2 } }).where(eq(integracao.id, integracaoId));
    await executarSincronizacao(await novaExecucao(integracaoId, "carga_historica", "historica"), amb());
    // Meses 2026-01 (referência), 02 e 03 → grava fev e mar. Planejado = versão 1; realizado = versão 0.
    expect(await avancoDe(fx.obraId["A-1"])).toEqual([
      ["planejado", 1, "2026-02-01", 0, 8750],
      ["planejado", 1, "2026-03-01", 0, 8750],
      ["realizado", 0, "2026-02-01", 0, 7000], // (1000×0,4 + 3000×0,8) / 4000
      ["realizado", 0, "2026-03-01", 0, 7000],
    ]);

    // A obra andou: o item 2 foi concluído. Uma consulta por obra, e o "no mês" sai do que já estava gravado.
    fake.dados.itensOrcamento = itens().map((i) => ({ ...i, ...((i as { wbsCode?: string }).wbsCode === "01.002" ? { percentComplete: 100 } : {}) }));
    fake.log.length = 0;
    await rodar();
    expect(fake.log.filter((l) => l.caminho.endsWith("building-cost-estimation-items")).map((l) => `${l.query.get("buildingId")} ${l.query.get("dataDate")}`)).toEqual(["101 2026-03-15", "102 2026-03-15"]);
    expect((await avancoDe(fx.obraId["A-1"])).at(-1)).toEqual(["realizado", 0, "2026-03-01", 1500, 8500]);
  });

  it("obra formada por dois cadastros do ERP: valores somam e o avanço pesa pelo orçamento de cada um", async () => {
    await getDb().delete(avancoFisico).where(eq(avancoFisico.obraId, fx.obraId["A-1"]));
    await getDb().update(integracaoObra).set({ obraId: fx.obraId["A-1"] }).where(and(eq(integracaoObra.integracaoId, integracaoId), eq(integracaoObra.idOrigem, "102")));
    await getDb().update(integracao).set({ config: { indexadorCorrecaoId: 1, sincronizarAvanco: true, mesesAvanco: 1 } }).where(eq(integracao.id, integracaoId));
    fake.dados.itensOrcamento = [
      ...itens(), // obra 101: 4.000 com 70% medido
      itemOrcamentoFake({ buildingId: 102, wbsCode: "09.001", workItemId: 1, totalPrice: 6000, scheduledPercentComplete: 0, percentComplete: 0, pricesByCategory: [{ category: "LABOR", totalPrice: 6000 }] }),
    ];
    fake.dados.parcelasPagar = [parcelaPagarFake(1, { billDate: "2026-02-10" }), parcelaPagarFake(2, { billDate: "2026-02-10", paymentsCategories: [{ costCenterId: 102, financialCategoryId: "2.01.01", financialCategoryRate: 100 }] })];
    const { linha } = await rodar();
    expect(linha.status).toBe("concluida");
    expect((await doErp()).map((l) => l.obraId)).toEqual([fx.obraId["A-1"], fx.obraId["A-1"]]);

    const orc = (await orcamentoDaObra(fx.obraId["A-1"])).filter((o) => o.vigente);
    expect(orc.reduce((s, o) => s + o.valorPrevistoCentavos, 0)).toBe(1_000_000);
    expect((await avancoDe(fx.obraId["A-1"])).at(-1)).toEqual(["realizado", 0, "2026-03-01", 0, 2800]); // 2.800 de 10.000

    // Sincronizar de novo não apaga o orçamento de um ao gravar o do outro.
    await rodar();
    expect((await orcamentoDaObra(fx.obraId["A-1"])).filter((o) => o.vigente).reduce((s, o) => s + o.valorPrevistoCentavos, 0)).toBe(1_000_000);
  });
});

describe("auditoria", () => {
  it("cada sincronização concluída fica registrada, atribuída ao sistema", async () => {
    fake.dados.parcelasPagar = [parcelaPagarFake(1, { billDate: "2026-02-10" })];
    await rodar();
    const eventos = await getDb().select().from(auditoria).where(and(eq(auditoria.entidade, "integracao"), eq(auditoria.entidadeId, integracaoId)));
    expect(eventos).toHaveLength(1);
    expect(eventos[0]).toMatchObject({ acao: "sincronizar", usuarioNome: "Sistema (sincronização)", empresaId: fx.ids.empresaA });
  });
});
