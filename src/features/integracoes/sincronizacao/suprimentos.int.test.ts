import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { atualizarLancamento, criarLancamento, excluirLancamento } from "@/features/lancamentos/service";
import { type FakeSienge, CREDENCIAIS_FAKE, contratoFake, iniciarFakeSienge, itemOrcamentoFake, medicaoFake, parcelaPagarFake, pedidoFake, solicitacaoFake } from "@/test/fake-sienge";
import { type TenantFixture, createTenantFixture } from "@/test/fixtures";
import { getDb, getPool } from "@/server/db/client";
import { auditoria, compromisso, compromissoApropriacao, integracao, integracaoObra, lancamento, medicao, obra, sincronizacao, solicitacaoCompra } from "@/server/db/schema";
import { criptografar } from "../crypto";
import { criarAdapter } from "../erp/registro";
import { LimitadorTaxa } from "../erp/rate-limit";
import type { AtualizarIntegracaoInput } from "../schema";
import { atualizarIntegracao, excluirIntegracao, salvarVinculos } from "../service";
import { executarSincronizacao } from "../sync";
import { LIMITES } from "./suprimentos";

let fx: TenantFixture;
let fake: FakeSienge;
let id: string;

const HOJE = "2026-03-15";
const db = () => getDb();

beforeAll(async () => {
  fx = await createTenantFixture();
  fake = await iniciarFakeSienge("demo");
});

afterAll(async () => {
  await db().delete(auditoria).where(inArray(auditoria.empresaId, [fx.ids.empresaA, fx.ids.empresaB]));
  await db().delete(lancamento).where(inArray(lancamento.empresaId, [fx.ids.empresaA, fx.ids.empresaB]));
  await db().delete(integracao).where(inArray(integracao.empresaId, [fx.ids.empresaA, fx.ids.empresaB]));
  await fx?.cleanup();
  await fake?.fechar();
  await getPool().end();
});

// Integração e endereço novos a cada teste: a cota do dia é somada por endereço.
let n = 0;
beforeEach(async () => {
  await db().delete(lancamento).where(eq(lancamento.empresaId, fx.ids.empresaA));
  await db().delete(integracao).where(eq(integracao.empresaId, fx.ids.empresaA));
  await db().update(obra).set({ suprimentosLidoEm: null }).where(eq(obra.empresaId, fx.ids.empresaA));
  fake.dados = { empreendimentos: [], parcelasPagar: [], parcelasReceber: [], itensOrcamento: [] };
  fake.log.length = 0;
  fake.falhas = {};
  id = crypto.randomUUID();
  await db().insert(integracao).values({
    id,
    empresaId: fx.ids.empresaA,
    erp: "sienge",
    nome: `Sienge ${id.slice(0, 6)}`,
    endereco: `${fake.url}${"/".repeat(++n)}`,
    credenciaisEnc: criptografar(JSON.stringify(CREDENCIAIS_FAKE), `integracao:${id}`).valor,
    status: "ativa",
    config: { indexadorCorrecaoId: 1, mesesPorConsulta: 12, sincronizarOrcamento: false, sincronizarAvanco: false },
  });
  await db().insert(integracaoObra).values([
    { empresaId: fx.ids.empresaA, integracaoId: id, obraId: fx.obraId["A-1"], idOrigem: "101" },
    { empresaId: fx.ids.empresaA, integracaoId: id, obraId: fx.obraId["A-2"], idOrigem: "102" },
  ]);
});

const rodar = async (gatilho: "manual" | "agendada" = "manual", aoDetalhar?: () => Promise<void>) => {
  fake.log.length = 0;
  const [s] = await db().insert(sincronizacao).values({ empresaId: fx.ids.empresaA, integracaoId: id, gatilho, escopo: { tipo: "incremental" } }).returning({ id: sincronizacao.id });
  await executarSincronizacao(s!.id, {
    hoje: () => HOJE,
    fabrica: (i, a) => {
      const adapter = criarAdapter(i, a);
      const detalhar = adapter.detalharCompromisso.bind(adapter);
      if (aoDetalhar) adapter.detalharCompromisso = async (c) => (await aoDetalhar(), detalhar(c));
      return adapter;
    },
    ambiente: { permitirCustom: true, http: { baseBackoffMs: 1, maxBackoffMs: 5, timeoutMs: 5000 }, limitadores: { rest: new LimitadorTaxa(10_000, 6_000_000), bulk: new LimitadorTaxa(10_000, 6_000_000) }, hoje: () => HOJE },
  });
  const [linha] = await db().select().from(sincronizacao).where(eq(sincronizacao.id, s!.id));
  return { linha: linha!, log: (linha!.log as { msg: string }[]).map((l) => l.msg).join("\n") };
};
const configurar = (extra: Record<string, unknown>) =>
  db().update(integracao).set({ config: { indexadorCorrecaoId: 1, mesesPorConsulta: 12, sincronizarOrcamento: false, sincronizarAvanco: false, ...extra } }).where(eq(integracao.id, id));

const rest = () => fake.log.filter((l) => l.caminho.startsWith("/v1/")).map((l) => l.caminho.slice("/v1".length));
const compromissos = async () => (await db().select().from(compromisso).where(eq(compromisso.integracaoId, id))).sort((a, b) => a.idOrigem.localeCompare(b.idOrigem));
/** [número, saldo, previsto, adiantado, entra na conta] */
const contas = async () => (await compromissos()).map((c) => [c.numero, c.saldoCentavos, c.previstoCentavos, c.adiantadoCentavos, c.contaCentavos]);
const fatias = async () =>
  (await db().select().from(compromissoApropriacao).where(eq(compromissoApropriacao.empresaId, fx.ids.empresaA))).map((f) => [f.unidadeCodigo, f.itemCodigo, f.saldoCentavos, f.contaCentavos]).sort();

/** Título de previsão em aberto no contas a pagar. */
const previsao = (billId: number, valor: number, extra: Record<string, unknown> = {}) =>
  parcelaPagarFake(1, { billId, documentIdentificationId: "PREV", documentNumber: String(billId), forecastDocument: "S", creditorId: 7, creditorName: "Cimentos do Sul Ltda", originId: "AC", originalAmount: valor, balanceAmount: valor, payments: [], billDate: "2026-03-01", dueDate: "2026-04-10", ...extra });
/** Nota em aberto, criada pelo recebimento de um pedido. */
const nota = (billId: number, valor: number, extra: Record<string, unknown> = {}) => previsao(billId, valor, { documentIdentificationId: "NF", forecastDocument: null, ...extra });

describe("leitura de pedidos, contratos, medições e solicitações", () => {
  const cenario = () => {
    fake.dados.parcelasPagar = [previsao(41300, 1000)];
    fake.dados.pedidos = [pedidoFake(1182, { forecastBillId: 41300 }), pedidoFake(1188, { falta: 40, item: "01.002", supplierId: 9 }), pedidoFake(1190, { status: "FULLY_DELIVERED" }), pedidoFake(1191, { status: "CANCELED" })];
    fake.dados.contratos = [
      contratoFake("14", { medido: 30, _medicoes: [medicaoFake(1, 1000, { _titulos: [41400, 41401] }), medicaoFake(2, 500, { finalized: false, valueToRelease: 500, _itens: [{ buildingUnitId: 1, measuredLaborValue: 500, measuredMaterialValue: 0, buildingAppropriations: [{ buildingUnitId: 1, sheetItemId: 900, percentage: 100 }] }] })], _aditivos: [{ buildingId: 101, totalLaborValue: 400, totalMaterialValue: 0 }] }),
      contratoFake("99", { contractType: "CONTRACTED" }),
    ];
    fake.dados.solicitacoes = [solicitacaoFake(451), solicitacaoFake(452, { purchaseRequestStatus: "ATTENDED" })];
  };

  it("grava o saldo por item, desconta a previsão do pedido e guarda medições, títulos e solicitações", async () => {
    cenario();
    const { linha, log } = await rodar();
    expect(linha.status).toBe("concluida");
    expect(log).toMatch(/Pedidos e contratos lidos de 2 obra\(s\): 3 em aberto, 1 item\(ns\) solicitado\(s\)/);

    // O contrato: 70 m² × R$ 50 a medir + R$ 500 medidos sem título. O 1182 já está previsto no contas a pagar.
    expect(await contas()).toEqual([
      ["CT 14", 400_000, 0, 0, 400_000],
      ["PC 1182", 100_000, 100_000, 0, 0],
      ["PC 1188", 40_000, 0, 0, 40_000],
    ]);
    expect((await compromissos()).map((c) => [c.numero, c.fornecedor, c.descricao, c.detalhado, c.iniciado, c.obraId === fx.obraId["A-1"]])).toEqual([
      ["CT 14", "Empreiteira Exemplo", "Alvenaria", true, true, true],
      ["PC 1182", "Cimentos do Sul Ltda", "Cimento CP II", true, false, true], // o nome veio do contas a pagar
      ["PC 1188", null, "Cimento CP II", true, true, true],
    ]);
    expect(await fatias()).toEqual([
      ["101/1", "01.001", 100_000, 0],
      ["101/1", "01.002", 40_000, 40_000],
      ["101/1", "02.001", 400_000, 400_000],
    ]);
    const [contrato] = (await compromissos()).filter((c) => c.tipo === "contrato");
    expect(contrato).toMatchObject({ valorCentavos: 500_000, aLiberarCentavos: 50_000, aditivos: 1, aditivosCentavos: 40_000, prazo: "2026-12-31" });
    expect((await db().select().from(medicao).where(eq(medicao.compromissoId, contrato!.id))).map((m) => [m.numero, m.valorCentavos, m.aLiberarCentavos, m.finalizada, m.titulos]).sort()).toEqual([
      [1, 100_000, 0, true, ["41400", "41401"]],
      [2, 50_000, 50_000, false, null],
    ]);
    expect((await db().select().from(solicitacaoCompra).where(eq(solicitacaoCompra.integracaoId, id))).map((s) => [s.numero, s.descricao, s.estimadoCentavos])).toEqual([["451", "Tinta acrílica", 181_000]]);

    const lidas = await db().select({ em: obra.suprimentosLidoEm }).from(obra).where(inArray(obra.id, [fx.obraId["A-1"], fx.obraId["A-2"]]));
    expect(lidas.every((o) => o.em !== null)).toBe(true);
  });

  it("a conta acompanha a leitura: se ela cair no meio, nada fica somado a mais nem de fora", async () => {
    cenario();
    const momentos: unknown[] = [];
    await rodar("manual", async () => {
      const [o] = await db().select({ em: obra.suprimentosLidoEm }).from(obra).where(eq(obra.id, fx.obraId["A-1"]));
      momentos.push([(await contas()).map((c) => [c[0], c[1], c[4]]), o!.em !== null]);
    });
    // Do maior para o menor. O que já teve entrega ou medição só soma depois do detalhe dele.
    expect(momentos).toEqual([
      [[["CT 14", 0, 0], ["PC 1182", 100_000, 0], ["PC 1188", 0, 0]], true],
      [[["CT 14", 400_000, 400_000], ["PC 1182", 100_000, 0], ["PC 1188", 0, 0]], true],
      [[["CT 14", 400_000, 400_000], ["PC 1182", 100_000, 0], ["PC 1188", 0, 0]], true],
    ]);
  });

  it("sincronizar de novo não muda nada e só relê o que pode ter mudado", async () => {
    cenario();
    await rodar();
    const antes = [await contas(), await fatias()];
    await rodar();
    expect([await contas(), await fatias()]).toEqual(antes);
    // Lista de sempre + detalhe só do pedido com entrega parcial (a lista não mostra entregas).
    expect(rest().filter((c) => c.includes("/items") && c.startsWith("/purchase-orders"))).toEqual(["/purchase-orders/1188/items", "/purchase-orders/1188/items/1/delivery-schedules", "/purchase-orders/1188/items/1/buildings-appropriations"]);
    expect(rest().filter((c) => c.startsWith("/supply-contracts/"))).toEqual(["/supply-contracts/all", "/supply-contracts/measurements/all", "/supply-contracts/addenda", "/supply-contracts/all"]);
  });

  it("chegou a nota: a previsão baixa, o saldo baixa junto e o total não muda", async () => {
    cenario();
    await rodar();
    // R$ 300 entregues: o Sienge tira 300 da previsão e cria a nota.
    fake.dados.parcelasPagar = [previsao(41300, 700), nota(41500, 300)];
    fake.dados.pedidos![0] = pedidoFake(1182, { forecastBillId: 41300, falta: 70, modifiedAt: "2026-03-14T09:00:00" });
    await rodar();
    expect((await contas())[1]).toEqual(["PC 1182", 70_000, 70_000, 0, 0]);
    const aPagar = await db().select().from(lancamento).where(eq(lancamento.integracaoId, id));
    expect(aPagar.reduce((s, l) => s + l.valorCentavos, 0) + (await compromissos()).filter((c) => c.numero === "PC 1182").reduce((s, c) => s + c.contaCentavos, 0)).toBe(100_000);
  });

  it("sem título de previsão no ERP, o saldo do pedido soma inteiro; o adiantamento ao fornecedor sai dele, antes e depois de pago", async () => {
    fake.dados.pedidos = [pedidoFake(1182)];
    const adiantamento = (extra: Record<string, unknown>) =>
      parcelaPagarFake(1, { billId: 41600, creditorId: 7, originalAmount: 250, originId: "CP", paymentsCategories: [{ costCenterId: 101, financialCategoryId: "2.09.01", financialCategoryName: "Adiantamento a Fornecedores", financialCategoryRate: 100 }], ...extra });
    // Lançado e ainda não pago: já soma no contas a pagar.
    fake.dados.parcelasPagar = [adiantamento({ balanceAmount: 250, payments: [] })];
    await rodar();
    expect(await contas()).toEqual([["PC 1182", 100_000, 0, 25_000, 75_000]]);
    for (const operationTypeName of ["Pagamento", "Adiantamento"]) {
      fake.dados.parcelasPagar = [adiantamento({ balanceAmount: 0, payments: [{ sequencialNumber: 1, operationTypeName, grossAmount: 250, netAmount: 250, paymentDate: "2026-03-10" }] })];
      await rodar();
      expect(await contas(), operationTypeName).toEqual([["PC 1182", 100_000, 0, 25_000, 75_000]]);
    }
    // A nota de 250 usou o adiantamento: ele sai de cena e o saldo, entregue, também.
    fake.dados.pedidos = [pedidoFake(1182, { falta: 75, modifiedAt: "x" })];
    fake.dados.parcelasPagar.push(nota(41700, 250, { balanceAmount: 0, payments: [{ sequencialNumber: 1, operationTypeName: "Abatimento de Adiantamento", grossAmount: 250, netAmount: 250, paymentDate: "2026-03-12" }] }));
    await rodar();
    expect(await contas()).toEqual([["PC 1182", 75_000, 0, 0, 75_000]]);
  });

  it("pedido entregue ou cancelado sai; se algum registro veio ilegível, nada é apagado", async () => {
    cenario();
    await rodar();
    fake.dados.pedidos = [{ id: "ilegível" as unknown as number, buildingId: 101, status: "PENDING" }];
    const { linha, log } = await rodar();
    expect(log).toMatch(/Pedido de compra: registro descartado/);
    expect(linha.status).toBe("concluida_com_erros");
    expect(await compromissos()).toHaveLength(3);

    fake.dados.pedidos = [];
    await rodar();
    expect((await compromissos()).map((c) => c.numero)).toEqual(["CT 14"]);
  });

  it("muitos somem de uma vez no automático: pode ser falha do ERP, nada é apagado até a sincronização manual", async () => {
    fake.dados.pedidos = Array.from({ length: 25 }, (_, i) => pedidoFake(2000 + i));
    await rodar();
    fake.dados.pedidos = [];
    await db().update(integracaoObra).set({ suprimentosLidoEm: null }).where(eq(integracaoObra.integracaoId, id));
    expect((await rodar("agendada")).log).toMatch(/25 pedidos e contratos de 25 sumiram do ERP de uma vez/);
    expect(await compromissos()).toHaveLength(25);
    await rodar("manual");
    expect(await compromissos()).toHaveLength(0);
  });

  it("no automático lê uma vez por dia, e de novo quando chega nota de compra ou medição", async () => {
    cenario();
    await rodar("agendada");
    const marcar = () => db().update(integracaoObra).set({ suprimentosLidoEm: new Date(`${HOJE}T12:00:00-03:00`) }).where(eq(integracaoObra.integracaoId, id));
    await marcar();
    await rodar("agendada");
    expect(rest()).toEqual([]);
    // Nota do módulo de compras na obra 101: só ela é relida.
    fake.dados.parcelasPagar.push(nota(41500, 300));
    await rodar("agendada");
    expect(rest().filter((c) => c === "/supply-contracts/all")).toHaveLength(1);
  });

  it("detalhe demorado: o que falta fica para a próxima, sem sumir da tela nem somar pela metade", async () => {
    cenario();
    const antes = LIMITES.minutosDeDetalhe;
    LIMITES.minutosDeDetalhe = -1;
    try {
      const { log } = await rodar();
      expect(log).toMatch(/3 pedido\(s\) ou contrato\(s\) ficaram para a próxima sincronização/);
    } finally {
      LIMITES.minutosDeDetalhe = antes;
    }
    // O pedido intacto já entra pelo total; o que teve entrega ou medição espera o saldo.
    expect((await compromissos()).map((c) => [c.numero, c.detalhado, c.saldoConhecido, c.saldoCentavos])).toEqual([["CT 14", false, false, 0], ["PC 1182", false, true, 100_000], ["PC 1188", false, false, 0]]);
    expect(await fatias()).toEqual([["", "", 100_000, 0]]);
    // Para as telas a obra já traz compras; para a leitura, ela ainda não terminou.
    expect((await db().select().from(obra).where(eq(obra.id, fx.obraId["A-1"])))[0]!.suprimentosLidoEm).not.toBeNull();
    expect((await db().select().from(integracaoObra).where(and(eq(integracaoObra.integracaoId, id), eq(integracaoObra.idOrigem, "101"))))[0]!.suprimentosLidoEm).toBeNull();
    await rodar("agendada");
    expect((await contas()).map((c) => c[1])).toEqual([400_000, 100_000, 40_000]);
  });
});

describe("cota e acesso", () => {
  it("cota REST acaba no meio: o pedido fica com o total do cabeçalho e a próxima completa", async () => {
    fake.dados.pedidos = [pedidoFake(1182)];
    await configurar({ limiteRestDia: 4 }); // 2 de pedidos, 1 de contratos e a dos itens
    const { linha, log } = await rodar();
    expect(linha).toMatchObject({ status: "concluida_com_erros", chamadasRest: 4 });
    expect(log).toMatch(/Limite diário de consultas REST atingido: 4\. .*continua na próxima/);
    expect(await contas()).toEqual([["PC 1182", 100_000, 0, 0, 100_000]]);
    expect(await fatias()).toEqual([["", "", 100_000, 100_000]]);

    await configurar({ limiteRestDia: 1000 });
    await rodar("agendada");
    expect(await fatias()).toEqual([["101/1", "01.001", 100_000, 100_000]]);
  });

  it("a cota BULK acabar no orçamento não impede a leitura dos pedidos, que usam outra cota", async () => {
    fake.dados.pedidos = [pedidoFake(1182)];
    fake.dados.itensOrcamento = [itemOrcamentoFake({ wbsCode: "01.001", workItemId: 1, totalPrice: 1000 })];
    await configurar({ sincronizarOrcamento: true, limiteBulkDia: 6 }); // as 6 das contas
    const { linha, log } = await rodar();
    expect(linha.status).toBe("concluida_com_erros");
    expect(log).toMatch(/consultas em massa \(BULK\) atingido: 6/);
    expect(await contas()).toEqual([["PC 1182", 100_000, 0, 0, 100_000]]);
  });

  it("usuário da API sem acesso a suprimentos: um aviso só, e as contas continuam sendo lidas", async () => {
    fake.dados.parcelasPagar = [previsao(41300, 1000)];
    fake.dados.semAcessoASuprimentos = true;
    const { linha, log } = await rodar();
    expect(linha.status).toBe("concluida_com_erros");
    expect(log.match(/não tem acesso a pedidos de compra/g)).toHaveLength(1);
    expect(rest()).toHaveLength(1);
    expect(await db().select().from(lancamento).where(eq(lancamento.integracaoId, id))).toHaveLength(1);
    expect((await db().select().from(integracao).where(eq(integracao.id, id)))[0]!.status).toBe("ativa");
  });
});

describe("o que mais muda a conta", () => {
  const admin = () => fx.ctx.admin;
  /** Contrato de R$ 5.000 e uma previsão de R$ 2.000 do mesmo fornecedor lançada direto no financeiro. */
  const comDuvida = async () => {
    fake.dados.contratos = [contratoFake("14")];
    fake.dados.parcelasPagar = [previsao(41800, 2000, { creditorId: 8, creditorName: "Empreiteira Exemplo", originId: "CP" })];
    await rodar();
  };
  const formulario = (extra: Partial<AtualizarIntegracaoInput>): AtualizarIntegracaoInput => ({
    empresaId: fx.ids.empresaA, erp: "sienge", nome: `Sienge ${id.slice(0, 6)}`, endereco: `${fake.url}${"/".repeat(n)}`, usuario: "", senha: "", agendamento: "manual", indexadorCorrecaoId: 1,
    mesesHistorico: 24, mesesReprocessar: 3, mesesFuturos: 6, mesesPorConsulta: 12, limiteBulkDia: null, limiteRestDia: null, valorPagamento: "liquido", tiposBaixaPagos: "", escalaPercentual: "0-100",
    sincronizarOrcamento: false, sincronizarAvanco: false, sincronizarSuprimentos: true, previsoesSemVinculo: "descobrir", ...extra,
  });

  it("previsão sem ligação com a compra: desconta com dúvida até a empresa dizer; a resposta vale na hora", async () => {
    await comDuvida();
    expect((await compromissos())[0]).toMatchObject({ previstoCentavos: 200_000, duvidaCentavos: 200_000, contaCentavos: 300_000 });
    await atualizarIntegracao(admin(), id, formulario({ previsoesSemVinculo: "descontar" }));
    expect((await compromissos())[0]).toMatchObject({ previstoCentavos: 200_000, duvidaCentavos: 0, contaCentavos: 300_000 });
    await atualizarIntegracao(admin(), id, formulario({ previsoesSemVinculo: "somar" }));
    expect((await compromissos())[0]).toMatchObject({ previstoCentavos: 0, duvidaCentavos: 0, contaCentavos: 500_000 });
    expect(await fatias()).toEqual([["101/1", "02.001", 500_000, 500_000]]);
  });

  it("previsão lançada à mão para o fornecedor entra na conta e, se excluída, sai", async () => {
    fake.dados.contratos = [contratoFake("14")];
    await rodar();
    const dados = { obraId: fx.obraId["A-1"], tipo: "custo" as const, situacao: "a_realizar" as const, classe: "operacional" as const, isPrevisao: true, valorCentavos: 120_000, dataCompetencia: "2026-04-01", dataVencimento: "2026-04-30", dataLiquidacao: "", categoriaId: fx.categoriaId.A, etapaId: "", contraparte: "EMPREITEIRA EXEMPLO LTDA", documento: "", descricao: "" };
    const { id: manual } = await criarLancamento(admin(), dados);
    expect((await compromissos())[0]).toMatchObject({ duvidaCentavos: 120_000, contaCentavos: 380_000 });
    await atualizarLancamento(admin(), manual, { ...dados, valorCentavos: 50_000 });
    expect((await compromissos())[0]!.contaCentavos).toBe(450_000);
    await excluirLancamento(admin(), manual);
    expect((await compromissos())[0]).toMatchObject({ duvidaCentavos: 0, contaCentavos: 500_000 });
  });

  it("desligar a leitura tira pedidos e contratos do comprometido", async () => {
    await comDuvida();
    await atualizarIntegracao(admin(), id, formulario({ sincronizarSuprimentos: false }));
    expect(await compromissos()).toEqual([]);
    expect((await db().select().from(obra).where(eq(obra.id, fx.obraId["A-1"])))[0]!.suprimentosLidoEm).toBeNull();
    await rodar();
    expect(rest()).toEqual([]);
  });

  it("desvincular a obra apaga só as compras dela e mantém a leitura das outras", async () => {
    fake.dados.pedidos = [pedidoFake(1182), pedidoFake(1183, { buildingId: 102 })];
    await rodar();
    const lida = async (codigo: "A-1" | "A-2") => (await db().select().from(obra).where(eq(obra.id, fx.obraId[codigo])))[0]!.suprimentosLidoEm;
    const quando = await lida("A-1");
    await salvarVinculos(admin(), id, [{ idOrigem: "101", obraId: fx.obraId["A-1"] }]);
    expect((await compromissos()).map((c) => c.numero)).toEqual(["PC 1182"]);
    expect([await lida("A-1"), await lida("A-2")]).toEqual([quando, null]);
    // Passou para outra obra do EVCO: some da antiga na hora e aparece na nova na próxima leitura.
    await salvarVinculos(admin(), id, [{ idOrigem: "101", obraId: fx.obraId["A-2"] }]);
    expect(await compromissos()).toEqual([]);
    await rodar();
    expect((await compromissos()).map((c) => c.obraId)).toEqual([fx.obraId["A-2"]]);
  });

  it("excluir a integração leva as compras junto", async () => {
    fake.dados.pedidos = [pedidoFake(1182)];
    await rodar();
    await excluirIntegracao(admin(), id);
    expect(await compromissos()).toEqual([]);
    expect((await db().select().from(obra).where(eq(obra.id, fx.obraId["A-1"])))[0]!.suprimentosLidoEm).toBeNull();
  });

  it("um pedido que mudou de obra no ERP não fica somando nas duas", async () => {
    fake.dados.pedidos = [pedidoFake(1182)];
    await rodar();
    fake.dados.pedidos = [pedidoFake(1182, { buildingId: 102 })];
    await rodar();
    expect((await compromissos()).map((c) => [c.obraOrigem, c.obraId])).toEqual([["102", fx.obraId["A-2"]]]);
  });

  it("os contadores e o registro da execução incluem os pedidos", async () => {
    fake.dados.pedidos = [pedidoFake(1182)];
    const { linha } = await rodar();
    expect(linha).toMatchObject({ lidos: 1, gravados: 1, erros: 0 });
    const [aberta] = await db().select({ n: sql<number>`count(*)::int` }).from(sincronizacao).where(and(eq(sincronizacao.integracaoId, id), eq(sincronizacao.status, "executando")));
    expect(aberta!.n).toBe(0);
  });
});
