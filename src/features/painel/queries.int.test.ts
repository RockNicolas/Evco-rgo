import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTenantFixture, type TenantFixture } from "@/test/fixtures";
import { getDb, getPool } from "@/server/db/client";
import { avancoFisico, compromisso, compromissoApropriacao, etapa, integracao, lancamento, obra, orcamento } from "@/server/db/schema";
import { custoNoFim } from "@/features/resultado/calculos";
import { filtrosPainelGeralSchema } from "./filtros";
import { carregarPainelDaObra, carregarPainelGeral } from "./queries";

const HOJE = "2026-12-21";
let fx: TenantFixture;

beforeAll(async () => {
  fx = await createTenantFixture();
  const db = getDb();
  const base = { empresaId: fx.ids.empresaA, obraId: fx.obraId["A-1"] };
  await db.delete(lancamento).where(eq(lancamento.obraId, base.obraId));
  await db.update(obra).set({ receitaContratadaCentavos: 5_000_00, dataInicio: "2026-10-01", dataFimPrevista: "2027-02-01", erpLidoEm: new Date("2026-12-21T10:40:00Z") }).where(eq(obra.id, base.obraId));
  // A A-2 tem receita e 1.000 pagos, mas nenhum orçamento.
  await db.update(obra).set({ receitaContratadaCentavos: 9_000_00 }).where(eq(obra.id, fx.obraId["A-2"]));
  const [e] = await db.insert(etapa).values({ ...base, codigo: "01", nome: "Fundação" }).returning({ id: etapa.id });
  await db.insert(orcamento).values({ ...base, etapaId: e!.id, categoriaId: fx.categoriaId.A, valorPrevistoCentavos: 1_000_00 });
  await db.insert(avancoFisico).values([
    { ...base, competencia: "2026-11-01", tipo: "planejado", pctMesBps: 5000, pctAcumBps: 5000 },
    { ...base, competencia: "2026-11-01", tipo: "realizado", pctMesBps: 4000, pctAcumBps: 4000 },
  ]);

  const v = (valor: number, extra: Partial<typeof lancamento.$inferInsert>) => ({
    ...base, categoriaId: fx.categoriaId.A, etapaId: e!.id, tipo: "custo" as const, situacao: "realizado" as const, valorCentavos: valor * 100, dataCompetencia: "2026-10-10", ...extra,
  });
  const pago = (data: string) => ({ dataLiquidacao: data });
  const aberto = (vencimento: string | null) => ({ situacao: "a_realizar" as const, dataVencimento: vencimento });
  await db.insert(lancamento).values([
    v(300, pago("2026-10-15")),
    v(500, pago("2026-12-10")),
    v(400, aberto("2026-12-01")), // vencida
    v(50, { ...pago("2026-11-10"), classe: "devolucao_socio" }), // sai do caixa, não é custo
    v(1500, { tipo: "receita", ...pago("2026-11-20") }),
    v(200, { tipo: "receita", ...pago("2026-11-20"), movimentaCaixa: false }), // quitada com adiantamento: é receita, não é caixa
    v(1000, { tipo: "receita", ...pago("2026-10-02"), classe: "aporte" }), // é caixa, não é receita
    v(700, { tipo: "receita", ...aberto("2027-01-10") }),
  ]);
});

afterAll(async () => {
  await getDb().delete(lancamento).where(inArray(lancamento.empresaId, [fx.ids.empresaA, fx.ids.empresaB]));
  await getDb().delete(integracao).where(eq(integracao.empresaId, fx.ids.empresaA)); // os compromissos caem junto
  await fx?.cleanup();
  await getPool().end();
});

describe("carregarPainelDaObra", () => {
  it("receita, custo, curva e caixa conferidos à mão", async () => {
    const { dados } = await carregarPainelDaObra(fx.ctx.empresaA, fx.obraId["A-1"], HOJE);
    expect(dados!.receita).toEqual({ contratada: 5_000_00, recebida: 1_700_00, aReceber: 700_00 });
    expect(dados!.etapas).toMatchObject([{ nome: "Fundação", natureza: "direto", orcado: 1_000_00, pago: 800_00, aPagar: 400_00 }]);
    expect(custoNoFim(dados!.etapas)).toBe(1_200_00);
    // Caixa: 1.500 + 1.000 − 300 − 500 − 50 = 1.650; depois saem 400 e entram 700.
    expect(dados!.caixa).toMatchObject({ saldoHoje: 1_650_00, entra: 700_00, sai: 400_00, negativo: null });
    expect(dados!.caixa!.pontos.map((p) => p.saldo / 100)).toEqual([1650, 1950, 1950, 1950, 1950, 1950]);
    expect(dados!.fisico).toEqual({ mes: "2026-11", executado: 4000, previsto: 5000 });
    expect(dados!.curva.map((p) => [p.mes, p.pago])).toEqual([["2026-10", 3000], ["2026-11", 3000], ["2026-12", 8000], ["2027-01", null], ["2027-02", null]]);
    expect(dados!.analises.map((a) => a.titulo)).toEqual(["Obra acima do orçado", "Fundação acima do orçado", "Obra atrás do previsto", "Contas vencidas em aberto"]);
    expect(dados!.obra.erpLidoEm).toEqual(new Date("2026-12-21T10:40:00Z"));
  });

  it("obra só com custos: sem receita não há caixa para prever, nem alerta de que falta dinheiro", async () => {
    const { empresaA } = fx.ids;
    const [nova] = await getDb().insert(obra).values({ empresaId: empresaA, codigo: "A-SC", nome: "Só custos", status: "ativa" }).returning({ id: obra.id });
    const custo = { empresaId: empresaA, obraId: nova!.id, categoriaId: fx.categoriaId.A, tipo: "custo" as const, valorCentavos: 100_00, dataCompetencia: "2026-10-10" };
    await getDb().insert(lancamento).values([{ ...custo, situacao: "realizado", dataLiquidacao: "2026-10-15" }, { ...custo, situacao: "a_realizar", dataVencimento: "2027-01-10" }]);
    const { dados } = await carregarPainelDaObra(fx.ctx.empresaA, nova!.id, HOJE);
    expect(dados).toMatchObject({ caixa: null, analises: [], receita: { contratada: null, recebida: 0, aReceber: 0 } });
    await getDb().delete(lancamento).where(eq(lancamento.obraId, nova!.id));
    await getDb().delete(obra).where(eq(obra.id, nova!.id));
  });

  it("sem obra na URL, abre a primeira em andamento; a que não é do usuário não abre", async () => {
    expect((await carregarPainelDaObra(fx.ctx.empresaA, undefined, HOJE)).dados!.obra.codigo).toBe("A-1");
    for (const quem of ["empresaB", "semVinculo"] as const) {
      const r = await carregarPainelDaObra(fx.ctx[quem], fx.obraId["A-1"], HOJE);
      expect(r.dados, quem).toBeNull();
      expect(r.obras.some((o) => o.codigo === "A-1"), quem).toBe(false);
    }
    expect((await carregarPainelDaObra(fx.ctx.clienteA, fx.obraId["A-1"], HOJE)).dados!.receita.recebida).toBe(1_700_00);
    expect((await carregarPainelDaObra(fx.ctx.clienteA, fx.obraId["A-2"], HOJE)).dados).toBeNull();
  });
});

describe("carregarPainelGeral", () => {
  const abrir = (quem: keyof TenantFixture["ctx"], filtros: Record<string, string> = {}) => carregarPainelGeral(fx.ctx[quem], filtrosPainelGeralSchema.parse(filtros), HOJE);
  const codigos = (p: Awaited<ReturnType<typeof abrir>>) => p.obras.map((o) => o.obra.codigo);

  it("cada obra com os mesmos números do painel dela, e o total das duas", async () => {
    const p = await abrir("empresaA");
    expect(codigos(p)).toEqual(["A-1", "A-2"]);
    const { dados } = await carregarPainelDaObra(fx.ctx.empresaA, fx.obraId["A-1"], HOJE);
    const a1 = p.obras[0]!;
    expect(a1).toMatchObject({ soma: { orcado: 1_000_00, pago: 800_00, aPagar: 400_00 }, fisico: dados!.fisico, resultado: { receita: 5_000_00, custo: 1_200_00, resultado: 3_800_00, bps: 7600 } });
    expect(a1.alertas).toEqual(dados!.analises.filter((a) => a.tom === "alerta"));
    expect(a1.alertas.map((a) => a.titulo)).toEqual(["Obra acima do orçado", "Fundação acima do orçado", "Obra atrás do previsto", "Contas vencidas em aberto"]);

    const a2 = p.obras[1]!;
    expect(a2.resultado).toEqual({ receita: 9_000_00, custo: null, resultado: null, bps: null });
    expect(p.resultado).toEqual(a1.resultado); // a A-2 não entra: sem orçamento, o lucro dela seria inventado
    expect(p.total.pago).toBe(a1.soma.pago + a2.soma.pago);
    expect(p.total.orcado).toBe(a1.soma.orcado + a2.soma.orcado);
    expect(p.lidoEm).toEqual(new Date("2026-12-21T10:40:00Z")); // só a A-1 foi lida do ERP
  });

  it("cada perfil vê só as próprias obras, mesmo pedindo outra empresa pela URL", async () => {
    expect(codigos(await abrir("clienteA"))).toEqual(["A-1"]);
    const b = await abrir("empresaB");
    expect(codigos(b).some((c) => c.startsWith("A-"))).toBe(false);
    expect(b.opcoes.empresas.map((e) => e.id)).toEqual([fx.ids.empresaB]);
    const alheia = await abrir("empresaB", { empresa: fx.ids.empresaA });
    expect(alheia.obras).toEqual([]);
    expect(alheia.total).toEqual({ orcado: 0, pago: 0, aPagar: 0, previsao: 0, pedidos: 0 });
    const ninguem = await abrir("semVinculo");
    expect(ninguem.obras).toEqual([]);
    expect(ninguem.opcoes).toEqual({ empresas: [], situacoes: [] });
  });

  it("filtra por empresa e por situação; valor inválido é ignorado", async () => {
    const deA = await abrir("admin", { empresa: fx.ids.empresaA });
    expect(codigos(deA)).toEqual(["A-1", "A-2"]);
    await getDb().update(obra).set({ status: "concluida" }).where(eq(obra.id, fx.obraId["A-2"]));
    const concluidas = await abrir("empresaA", { situacao: "concluida" });
    expect(codigos(concluidas)).toEqual(["A-2"]);
    expect(concluidas.resultado).toEqual({ receita: 9_000_00, custo: 1_000_00, resultado: 8_000_00, bps: 8889 }); // terminada, custou o que gastou
    expect(codigos(await abrir("empresaA", { situacao: "lixo" }))).toEqual(["A-1", "A-2"]);
  });
});

describe("pedidos e contratos nos painéis", () => {
  it("somam no comprometido e no resultado, com alerta do que está atrasado ou em dúvida, e só para quem vê a obra", async () => {
    const base = { empresaId: fx.ids.empresaA, obraId: fx.obraId["A-1"] };
    const [i] = await getDb().insert(integracao).values({ empresaId: fx.ids.empresaA, erp: "sienge", nome: "S", endereco: fx.tag }).returning({ id: integracao.id });
    const compra = { ...base, integracaoId: i!.id, obraOrigem: "101", situacao: "autorizado" as const, valorCentavos: 500_00 };
    const [p, c] = await getDb()
      .insert(compromisso)
      .values([
        { ...compra, tipo: "pedido", idOrigem: "1", numero: "PC 1", atrasado: true, saldoCentavos: 300_00, contaCentavos: 300_00 },
        { ...compra, tipo: "contrato", idOrigem: "2", numero: "CT 2", saldoCentavos: 500_00, previstoCentavos: 120_00, duvidaCentavos: 120_00, contaCentavos: 380_00 },
      ])
      .returning({ id: compromisso.id });
    await getDb().insert(compromissoApropriacao).values([
      { ...base, compromissoId: p!.id, itemCodigo: "01.001", saldoCentavos: 300_00, contaCentavos: 300_00 },
      { ...base, compromissoId: c!.id, itemCodigo: "01.002", saldoCentavos: 500_00, contaCentavos: 380_00 },
    ]);

    const { dados } = await carregarPainelDaObra(fx.ctx.empresaA, fx.obraId["A-1"], HOJE);
    expect(dados!.etapas).toMatchObject([{ nome: "Fundação", orcado: 1_000_00, pago: 800_00, aPagar: 400_00, pedidos: 680_00 }]);
    expect(custoNoFim(dados!.etapas)).toBe(1_880_00);
    // O caixa não muda: pedido e contrato ainda não têm data de pagamento.
    expect(dados!.caixa).toMatchObject({ saldoHoje: 1_650_00, entra: 700_00, sai: 400_00 });
    expect(dados!.analises.filter((a) => a.destino === "suprimentos").map((a) => a.titulo)).toEqual(["Entregas atrasadas", "Compras a conferir"]);

    const geral = await carregarPainelGeral(fx.ctx.empresaA, filtrosPainelGeralSchema.parse({}), HOJE);
    expect(geral.obras[0]).toMatchObject({ soma: { pedidos: 680_00 }, resultado: { custo: 1_880_00, resultado: 3_120_00 } });
    expect(geral.total.pedidos).toBe(680_00);
    expect((await carregarPainelGeral(fx.ctx.clienteA, filtrosPainelGeralSchema.parse({}), HOJE)).total.pedidos).toBe(680_00);
    const deB = await carregarPainelGeral(fx.ctx.empresaB, filtrosPainelGeralSchema.parse({ empresa: fx.ids.empresaA }), HOJE);
    expect(deB.total.pedidos).toBe(0);
  });
});
