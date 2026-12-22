import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { carregarPainelDaObra } from "@/features/painel/queries";
import { comprometido, porCodigo, somar } from "@/features/resultado/calculos";
import { getDb, getPool } from "@/server/db/client";
import { auditoria, avancoFisico, compromisso, compromissoApropriacao, etapa, integracao, integracaoObra, lancamento, obra, orcamento, rgoMensal, sincronizacao } from "@/server/db/schema";
import { withScope } from "@/server/db/scope";
import { createTenantFixture, type TenantFixture } from "@/test/fixtures";
import { quadroFinanceiro, quadroTecnico, saldoEmCaixa } from "./calculos";
import { filtrosRgoSchema } from "./filtros";
import { carregarRgo } from "./queries";
import { comentarMes, fecharMes, reabrirMes } from "./service";

const HOJE = "2026-12-22";
let fx: TenantFixture;
let A1: string;
let custo: (valor: number, extra: Partial<typeof lancamento.$inferInsert>) => typeof lancamento.$inferInsert;

beforeAll(async () => {
  fx = await createTenantFixture();
  A1 = fx.obraId["A-1"];
  const db = getDb();
  const base = { empresaId: fx.ids.empresaA, obraId: A1 };
  await db.delete(lancamento).where(eq(lancamento.obraId, A1));
  await db.update(obra).set({ dataInicio: "2026-09-01", erpLidoEm: new Date("2026-12-21T10:40:00Z"), suprimentosLidoEm: new Date("2026-12-21T10:40:00Z") }).where(eq(obra.id, A1));
  const [fundacao, estrutura] = await db
    .insert(etapa)
    .values([{ ...base, codigo: "01", nome: "Fundação" }, { ...base, codigo: "02", nome: "Estrutura" }])
    .returning({ id: etapa.id });
  await db.insert(orcamento).values([
    { ...base, etapaId: fundacao!.id, categoriaId: fx.categoriaId.A, valorPrevistoCentavos: 1_000_00 },
    { ...base, etapaId: estrutura!.id, categoriaId: fx.categoriaId.A, valorPrevistoCentavos: 4_000_00 },
  ]);
  const avanco = (mes: string, tipo: "planejado" | "realizado", acum: number) => ({ ...base, competencia: `${mes}-01`, tipo, pctMesBps: 0, pctAcumBps: acum });
  await db.insert(avancoFisico).values([
    avanco("2026-10", "planejado", 3000), avanco("2026-10", "realizado", 2800),
    avanco("2026-11", "planejado", 5000), avanco("2026-11", "realizado", 4800),
    avanco("2026-12", "planejado", 6000),
  ]);

  custo = (valor, extra) => ({ ...base, categoriaId: fx.categoriaId.A, etapaId: fundacao!.id, tipo: "custo", situacao: "realizado", valorCentavos: valor * 100, dataCompetencia: "2026-10-10", ...extra });
  const entrou = (valor: number, data: string, extra: Partial<typeof lancamento.$inferInsert> = {}) => custo(valor, { tipo: "receita", etapaId: null, dataCompetencia: data, dataLiquidacao: data, ...extra });
  const aberta = (dataCompetencia: string, dataVencimento: string) => ({ situacao: "a_realizar" as const, dataCompetencia, dataVencimento });
  await db.insert(lancamento).values([
    custo(300, { dataLiquidacao: "2026-10-15" }),
    custo(500, { dataCompetencia: "2026-11-05", dataLiquidacao: "2026-11-20" }),
    custo(400, { dataCompetencia: "2026-11-12", dataVencimento: "2026-12-05", dataLiquidacao: "2026-12-05" }), // em 30/11 ainda era a pagar
    custo(250, aberta("2026-11-28", "2026-12-30")),
    custo(90, aberta("2026-12-03", "2027-01-10")), // chegou depois
    custo(80, { dataCompetencia: "2026-12-02", dataLiquidacao: "2026-12-02" }), // chegou e foi paga depois
    custo(120, { ...aberta("2026-12-04", "2027-01-04"), moduloOrigem: "AC" }), // nota de um pedido: em 30/11 ainda era pedido
    custo(60, { ...aberta("2026-12-15", "2027-01-15"), isPrevisao: true }),
    custo(30, aberta("2027-01-10", "2027-01-10")), // conta com data futura
    custo(50, { classe: "devolucao_socio", dataLiquidacao: "2026-11-10" }),
    entrou(1000, "2026-10-02", { classe: "aporte" }),
    entrou(1500, "2026-11-20"),
    entrou(350, "2026-11-25", { classe: "adiantamento" }),
    entrou(200, "2026-11-21", { movimentaCaixa: false }), // quitada com adiantamento: não é dinheiro novo
    entrou(700, "2026-12-10"),
  ]);

  const [i] = await db.insert(integracao).values({ empresaId: fx.ids.empresaA, erp: "sienge", nome: "S", endereco: fx.tag }).returning({ id: integracao.id });
  await db.insert(integracaoObra).values({ ...base, integracaoId: i!.id, idOrigem: "101" });
  const compras = [{ numero: "PC 1", data: "2026-11-10", conta: 300 }, { numero: "PC 2", data: "2026-12-10", conta: 45 }, { numero: "CT 3", data: null, conta: 200 }];
  for (const c of compras) {
    const valor = { saldoCentavos: c.conta * 100, contaCentavos: c.conta * 100 };
    const [k] = await db
      .insert(compromisso)
      .values({ ...base, integracaoId: i!.id, obraOrigem: "101", tipo: c.data ? "pedido" : "contrato", idOrigem: c.numero, numero: c.numero, data: c.data, situacao: "autorizado", valorCentavos: c.conta * 100, ...valor })
      .returning({ id: compromisso.id });
    await db.insert(compromissoApropriacao).values({ ...base, compromissoId: k!.id, itemCodigo: "02.001", ...valor });
  }
});

afterAll(async () => {
  await getDb().delete(lancamento).where(inArray(lancamento.empresaId, [fx.ids.empresaA, fx.ids.empresaB]));
  await getDb().delete(integracao).where(eq(integracao.empresaId, fx.ids.empresaA));
  await fx?.cleanup();
  await getPool().end();
});

const abrir = async (mes?: string, quem: keyof TenantFixture["ctx"] = "empresaA", hoje = HOJE) => carregarRgo(fx.ctx[quem], filtrosRgoSchema.parse({ obra: A1, mes }), hoje);
const doMes = async (mes: string, hoje = HOJE) => (await abrir(mes, "empresaA", hoje)).rgo!;
const total = (r: { foto: Parameters<typeof saldoEmCaixa>[0] }) => somar(r.foto.etapas);

describe("a posição de cada mês", () => {
  it("mês que já terminou: só o que tem data até o último dia dele, conferido à mão", async () => {
    const r = await doMes("2026-11");
    expect(r).toMatchObject({ mes: "2026-11", fechamento: null, meses: [{ mes: "2026-11", fechado: false }, { mes: "2026-12", fechado: false }], podeReabrir: false });
    expect(r.foto).toMatchObject({ ate: "2026-11-30", comPedidos: true, erpLidoEm: "2026-12-21T10:40:00.000Z", fisico: { mes: "2026-11", executado: 4800, previsto: 5000 } });
    expect(r.foto.etapas).toMatchObject([
      { codigo: "01", nome: "Fundação", natureza: "direto", orcado: 1_000_00, pago: 800_00, aPagar: 740_00, previsao: 60_00, pedidos: 120_00 },
      { codigo: "02", nome: "Estrutura", natureza: "direto", orcado: 4_000_00, pago: 0, aPagar: 0, previsao: 0, pedidos: 500_00 },
    ]);
    expect(r.depois).toBe((90 + 80 + 45) * 100);
    expect(r.foto.caixa).toEqual({ recebido: 1_500_00, aportes: 1_000_00, adiantamentos: 350_00, devolucao: 50_00, temEntrada: true });
    expect(saldoEmCaixa(r.foto)).toBe(2_000_00);
    // Contados a partir de 30/11: a de 05/12 e a de 30/12 cabem em 30 dias; a de 10/01 tem 41 e a de 15/01, 46.
    expect(Object.fromEntries(r.foto.prazos.faixas.map((f) => [f.faixa, [f.comNota / 100, f.previsao / 100]]))).toMatchObject({ vencidas: [0, 0], ate30: [650, 0], ate45: [30, 0], ate60: [0, 60] });
    expect(r.foto.insumos).toEqual([{ grupo: "material", pago: 800_00, aPagar: 740_00, previsao: 60_00 }]);
    expect(r.foto.obra).toEqual({ dataInicio: "2026-09-01", dataFimPrevista: null, status: "planejada" });
    expect(r.foto.receita).toEqual({ contratada: null, recebida: 1_700_00, aReceber: 0 });
    expect(r.foto.apropriacao).toEqual({ semEtapa: 0, semItem: 1_540_00 });
    expect(r.foto.suprimentos).toMatchObject({
      solicitado: 0,
      pedidos: { quantidade: 2, falta: 345_00, atrasados: 0 },
      contratos: { quantidade: 1, falta: 200_00, atrasados: 0 },
      entra: 545_00,
    });
  });

  it("mês em andamento: os mesmos números do Painel da obra", async () => {
    const r = await doMes("2026-12");
    const { dados } = await carregarPainelDaObra(fx.ctx.empresaA, A1, HOJE);
    expect(r.foto.ate).toBe(HOJE);
    expect(dados!.etapas.toSorted(porCodigo)).toMatchObject(r.foto.etapas);
    expect(saldoEmCaixa(r.foto)).toBe(dados!.caixa!.saldoHoje);
    expect(r.foto.fisico).toEqual(dados!.fisico);
    expect(r.foto.receita).toEqual({ contratada: dados!.receita.contratada, recebida: dados!.receita.recebida, aReceber: dados!.receita.aReceber });
    expect(r.depois).toBe(0);
  });

  it("o que ficou de fora de novembro é exatamente o que dezembro soma", async () => {
    const novembro = await doMes("2026-11");
    const dezembro = await doMes("2026-12");
    expect(comprometido(total(dezembro)) - comprometido(total(novembro))).toBe(novembro.depois);
  });

  it("com o mês anterior ainda aberto, compara só o que tem data", async () => {
    const r = await doMes("2026-11");
    expect(r.anterior).toMatchObject({ mes: "2026-10", fechado: false });
    const linhas = Object.fromEntries([...quadroTecnico(r.mes, r.foto, r.anterior), ...quadroFinanceiro(r.foto, r.anterior)].map((l) => [l.chave, [l.anterior, l.atual, l.noMes]]));
    expect(linhas).toMatchObject({
      executado: [2800, 4800, 2000],
      previsto: [3000, 5000, 2000],
      comprometido: [null, 2_160_00, null],
      doOrcado: [null, 4320, null],
      pago: [300_00, 800_00, 500_00],
      aPagar: [null, 740_00, null],
      pedidos: [null, 620_00, null],
      recebido: [0, 1_500_00, 1_500_00],
      aportes: [1_000_00, 1_000_00, 0],
      saldo: [700_00, 2_000_00, 1_300_00],
    });
  });

  it("sem pedidos nem contratos lidos, a nota de compra que chegou depois também fica para o mês seguinte", async () => {
    await getDb().update(obra).set({ suprimentosLidoEm: null }).where(eq(obra.id, A1));
    const r = await doMes("2026-11");
    await getDb().update(obra).set({ suprimentosLidoEm: new Date("2026-12-21T10:40:00Z") }).where(eq(obra.id, A1));
    expect(r.foto.comPedidos).toBe(false);
    expect(r.depois).toBe((90 + 80 + 45 + 120) * 100);
  });
});

describe("quem vê", () => {
  it("cada perfil só as próprias obras; a de outro é como se não existisse", async () => {
    expect((await abrir("2026-11", "clienteA")).rgo!.foto).toEqual((await abrir("2026-11")).rgo!.foto);
    for (const quem of ["empresaB", "semVinculo"] as const) {
      const r = await abrir("2026-11", quem);
      expect(r, quem).toMatchObject({ obra: null, rgo: null });
      expect(r.obras.some((o) => o.id === A1), quem).toBe(false);
    }
    expect((await carregarRgo(fx.ctx.clienteA, { obra: fx.obraId["A-2"] }, HOJE)).rgo).toBeNull();
  });
});

describe("fechar, reabrir e comentar", () => {
  const fechar = (mes: string, hoje = HOJE, comentario = "") => fecharMes(fx.ctx.admin, { obraId: A1, mes, comentario }, hoje);
  const auditadas = () => getDb().select().from(auditoria).where(and(eq(auditoria.empresaId, fx.ids.empresaA), eq(auditoria.entidade, "rgo_mensal"))).orderBy(auditoria.criadoEm);

  it("só o próximo da fila, e só depois que o mês termina", async () => {
    await expect(fechar("2026-12")).rejects.toThrow("O RGO de dezembro de 2026 só pode ser fechado depois que o mês terminar.");
    await expect(fechar("2026-10")).rejects.toThrow("Os meses se fecham em ordem. O próximo é novembro de 2026.");
    await expect(fecharMes(fx.ctx.admin, { obraId: "00000000-0000-4000-8000-000000000000", mes: "2026-11", comentario: "" }, HOJE)).rejects.toThrow("Obra não encontrada.");
    expect(await getDb().select().from(rgoMensal).where(eq(rgoMensal.obraId, A1))).toEqual([]);
  });

  it("avisa que uma sincronização está em andamento", async () => {
    const [i] = await getDb().select({ id: integracao.id }).from(integracao).where(eq(integracao.empresaId, fx.ids.empresaA));
    const [s] = await getDb().insert(sincronizacao).values({ empresaId: fx.ids.empresaA, integracaoId: i!.id, gatilho: "manual", status: "executando", iniciadaEm: new Date() }).returning({ id: sincronizacao.id });
    expect((await abrir("2026-11", "admin")).rgo!.aFechar).toEqual({ mes: "2026-11", avisos: ["Há uma sincronização em andamento. Espere ela terminar antes de fechar."] });
    await getDb().update(sincronizacao).set({ status: "concluida" }).where(eq(sincronizacao.id, s!.id));
    expect((await abrir("2026-11", "admin")).rgo!.aFechar).toEqual({ mes: "2026-11", avisos: [] });
  });

  it("dois cliques ao mesmo tempo fecham uma vez só", async () => {
    const antes = await doMes("2026-11");
    const r = await Promise.allSettled([fechar("2026-11", HOJE, "Chuva parou a concretagem."), fechar("2026-11", HOJE, "Chuva parou a concretagem.")]);
    expect(r.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(r.find((x) => x.status === "rejected")).toMatchObject({ reason: { message: "O RGO de novembro de 2026 já foi fechado." } });

    const depois = await doMes("2026-11");
    expect(depois.foto).toEqual(antes.foto);
    expect(depois.anterior).toEqual(antes.anterior);
    expect(depois).toMatchObject({ fechamento: { mes: "2026-11", por: fx.ctx.admin.nome, comentario: "Chuva parou a concretagem." }, depois: 0, aFechar: null, podeReabrir: true });
    expect((await auditadas()).map((a) => [a.acao, a.resumo])).toEqual([["fechar", "RGO de novembro de 2026 fechado: A-1"]]);
  });

  it("nota atrasada não muda o mês fechado: a diferença aparece no seguinte", async () => {
    const novembro = await doMes("2026-11");
    const dezembro = await doMes("2026-12");
    const [atrasada] = await getDb().insert(lancamento).values(custo(70, { situacao: "a_realizar", dataCompetencia: "2026-11-15", dataVencimento: "2027-01-20" })).returning({ id: lancamento.id });
    await getDb().update(lancamento).set({ dataLiquidacao: "2026-11-29", situacao: "realizado" }).where(and(eq(lancamento.obraId, A1), eq(lancamento.valorCentavos, 250_00)));

    expect(await doMes("2026-11")).toEqual(novembro);
    const depois = await doMes("2026-12");
    expect(comprometido(total(depois))).toBe(comprometido(total(dezembro)) + 70_00);
    expect(depois.anterior).toMatchObject({ mes: "2026-11", fechado: true, foto: novembro.foto });
    const linha = quadroTecnico(depois.mes, depois.foto, depois.anterior).find((l) => l.chave === "comprometido");
    expect(linha).toMatchObject({ anterior: 2_160_00, atual: 2_445_00, noMes: 285_00 });

    await getDb().delete(lancamento).where(eq(lancamento.id, atrasada!.id));
    await getDb().update(lancamento).set({ dataLiquidacao: null, situacao: "a_realizar" }).where(and(eq(lancamento.obraId, A1), eq(lancamento.valorCentavos, 250_00)));
  });

  it("os meses seguem em ordem, e só o último fechado pode ser reaberto", async () => {
    const JANEIRO = "2027-01-05";
    await expect(fechar("2026-11", JANEIRO)).rejects.toThrow("já foi fechado");
    await fechar("2026-12", JANEIRO);
    const r = await doMes("2027-01", JANEIRO);
    expect(r.meses).toEqual([{ mes: "2026-11", fechado: true }, { mes: "2026-12", fechado: true }, { mes: "2027-01", fechado: false }]);
    expect((await doMes("2026-11", JANEIRO)).podeReabrir).toBe(false);

    await expect(reabrirMes(fx.ctx.admin, { obraId: A1, mes: "2026-11" })).rejects.toThrow("Só o último mês fechado pode ser reaberto: dezembro de 2026.");
    await reabrirMes(fx.ctx.admin, { obraId: A1, mes: "2026-12" });
    await expect(reabrirMes(fx.ctx.admin, { obraId: A1, mes: "2026-12" })).rejects.toThrow("O RGO de dezembro de 2026 não está fechado.");
    expect((await doMes("2026-12", JANEIRO)).aFechar!.mes).toBe("2026-12");
  });

  it("o comentário pode mudar depois; os números, nem pelo administrador", async () => {
    await comentarMes(fx.ctx.admin, { obraId: A1, mes: "2026-11", comentario: "Concreto entregue em dezembro." });
    expect((await doMes("2026-11")).fechamento!.comentario).toBe("Concreto entregue em dezembro.");
    await comentarMes(fx.ctx.admin, { obraId: A1, mes: "2026-11", comentario: "" });
    expect((await doMes("2026-11")).fechamento!.comentario).toBeNull();
    await expect(comentarMes(fx.ctx.admin, { obraId: A1, mes: "2026-12", comentario: "x" })).rejects.toThrow("não está fechado");

    const mudar = (campos: ReturnType<typeof sql>) => withScope(fx.ctx.admin, (tx) => tx.execute(sql`update rgo_mensal set ${campos} where obra_id = ${A1}`));
    for (const campos of [sql`foto = '{}'::jsonb`, sql`mes = '2020-01-01'`, sql`fechado_por = 'outra pessoa'`]) await expect(mudar(campos)).rejects.toMatchObject({ cause: { code: "42501" } });
  });

  it("empresa e cliente leem, mas não fecham, não reabrem e não comentam", async () => {
    for (const quem of ["empresaA", "clienteA"] as const) {
      const ctx = fx.ctx[quem];
      expect((await abrir("2026-11", quem)).rgo!.fechamento, quem).not.toBeNull();
      await expect(fecharMes(ctx, { obraId: A1, mes: "2026-12", comentario: "" }, "2027-01-05"), quem).rejects.toThrow();
      await reabrirMes(ctx, { obraId: A1, mes: "2026-11" }).catch(() => undefined);
      await comentarMes(ctx, { obraId: A1, mes: "2026-11", comentario: "não pode" }).catch(() => undefined);
    }
    const linhas = await getDb().select().from(rgoMensal).where(eq(rgoMensal.obraId, A1));
    expect(linhas.map((l) => [l.mes, l.comentario])).toEqual([["2026-11-01", null]]);
    // Mesmo sem o filtro da consulta, o banco não entrega o mês fechado de outra empresa.
    expect(await withScope(fx.ctx.empresaB, (tx) => tx.select().from(rgoMensal).where(eq(rgoMensal.obraId, A1)))).toEqual([]);
  });

  it("reabrir apaga a foto, que continua inteira na auditoria", async () => {
    const { foto } = await doMes("2026-11");
    await reabrirMes(fx.ctx.admin, { obraId: A1, mes: "2026-11" });
    expect(await doMes("2026-11")).toMatchObject({ fechamento: null, aFechar: { mes: "2026-11" } });
    const ultima = (await auditadas()).at(-1)!;
    expect(ultima).toMatchObject({ acao: "reabrir", antes: { mes: "2026-11", foto: { versao: 2, foto } } });
  });
});
