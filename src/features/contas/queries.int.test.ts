import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTenantFixture, type TenantFixture } from "@/test/fixtures";
import { getDb, getPool } from "@/server/db/client";
import { montarRelatorioDeContas } from "@/features/exportacoes/contas";
import { baixaSemPagamento, categoria, etapa, integracao, lancamento, lancamentoApropriacao, orcamento } from "@/server/db/schema";
import { type FiltrosAPagar, filtrosAPagarSchema, resolverPagas } from "./filtros";
import { type ListaContas, carregarContasAPagar, carregarContasPagas, contasParaExportar } from "./queries";

const HOJE = "2026-12-21";
let fx: TenantFixture;
const integracoes: Record<string, string> = {};
let equipamento: string;
let fundacao: string;

type Extra = Partial<typeof lancamento.$inferInsert> & { obra?: "A-1" | "A-2" | "B-1" };

/** Valores em reais, para dar para conferir de cabeça. */
async function conta(titulo: string | null, valor: number, { obra = "A-1", ...extra }: Extra) {
  const empresaId = obra === "B-1" ? fx.ids.empresaB : fx.ids.empresaA;
  const [l] = await getDb()
    .insert(lancamento)
    .values({
      empresaId,
      obraId: fx.obraId[obra],
      categoriaId: obra === "B-1" ? fx.categoriaId.B : fx.categoriaId.A,
      tipo: "custo",
      situacao: "a_realizar",
      valorCentavos: valor * 100,
      dataCompetencia: "2026-11-01",
      titulo: titulo?.split("/")[0] ?? null,
      parcela: titulo?.split("/")[1] ?? null,
      contraparte: titulo ? `Fornecedor ${titulo}` : null,
      documento: titulo ? `NF-${titulo.replace("/", "-")}` : null,
      ...(titulo ? { origem: "erp" as const, integracaoId: integracoes[empresaId] } : {}),
      ...extra,
    })
    .returning({ id: lancamento.id });
  return l!.id;
}

beforeAll(async () => {
  fx = await createTenantFixture();
  const db = getDb();
  for (const i of await db
    .insert(integracao)
    .values([fx.ids.empresaA, fx.ids.empresaB].map((empresaId) => ({ empresaId, erp: "sienge" as const, nome: "S", endereco: fx.tag })))
    .returning({ id: integracao.id, empresaId: integracao.empresaId }))
    integracoes[i.empresaId] = i.id;
  const [c] = await db.insert(categoria).values({ empresaId: fx.ids.empresaA, nome: "Equipamentos", grupo: "maquinas_equipamentos" }).returning({ id: categoria.id });
  equipamento = c!.id;
  const [e] = await db.insert(etapa).values({ empresaId: fx.ids.empresaA, obraId: fx.obraId["A-1"], codigo: "01", nome: "Fundação" }).returning({ id: etapa.id });
  fundacao = e!.id;
  await db.insert(orcamento).values({ empresaId: fx.ids.empresaA, obraId: fx.obraId["A-1"], etapaId: fundacao, categoriaId: fx.categoriaId.A, valorPrevistoCentavos: 10_000_00 });

  // --- A pagar ---
  await conta("1/1", 60, { dataVencimento: "2026-12-10" });
  await conta("1/1", 40, { dataVencimento: "2026-12-10", categoriaId: equipamento }); // mesma parcela, outra categoria
  const apropriada = await conta("1/2", 200, { dataVencimento: "2027-01-05" });
  await db.insert(lancamentoApropriacao).values(
    [["101/1", "Torre A", 150], ["101/2", "Torre B", 50]].map(([un, nome, valor]) => ({
      empresaId: fx.ids.empresaA,
      obraId: fx.obraId["A-1"],
      lancamentoId: apropriada,
      unidadeCodigo: un as string,
      unidadeNome: nome as string,
      itemCodigo: "1.001",
      itemNome: "Estacas",
      valorCentavos: (valor as number) * 100,
    })),
  );
  await conta("2/1", 300, { dataVencimento: "2027-02-10", isPrevisao: true });
  await conta(null, 10, { dataVencimento: null });
  await conta("3/1", 500, { dataVencimento: "2026-12-30", classe: "devolucao_socio" });
  await conta("4/1", 999, { dataVencimento: "2026-12-30", tipo: "receita" });
  await conta("5/1", 70, { obra: "A-2", dataVencimento: "2027-12-01" });
  await conta("6/1", 1000, { obra: "B-1", dataVencimento: "2026-12-22" });

  // --- Pagas --- (a fixture já traz 1.000 pagos em cada obra, em jan/2026, sem data de pagamento)
  const pago = (data: string, extra: Extra = {}) => ({ situacao: "realizado" as const, dataLiquidacao: data, tipoBaixa: "Pagamento", ...extra });
  await conta("7/1", 30, pago("2026-12-03"));
  await conta("7/1", 20, pago("2026-12-03", { categoriaId: equipamento }));
  await conta("7/1", 25, pago("2026-12-15"));
  await conta("8/1", 400, pago("2026-11-20"));
  await conta("9/1", 600, pago("2026-12-05", { classe: "devolucao_socio" }));
  await conta("10/1", 77, pago("2026-12-04", { movimentaCaixa: false }));
  await conta("11/1", 5000, pago("2026-12-04", { obra: "B-1" }));

  const baixa = (obra: "A-1" | "B-1", tipoBaixa: string, dataBaixa: string, valor: number, titulo: string) => {
    const empresaId = obra === "B-1" ? fx.ids.empresaB : fx.ids.empresaA;
    return { empresaId, obraId: fx.obraId[obra], integracaoId: integracoes[empresaId]!, tipo: "custo" as const, titulo, parcela: "1", tipoBaixa, dataBaixa, valorCentavos: valor * 100, idOrigem: `out:${titulo}/1:p1:101` };
  };
  await db.insert(baixaSemPagamento).values([
    baixa("A-1", "Cancelamento", "2026-12-07", 120, "20"),
    baixa("A-1", "Substituição", "2026-11-07", 5, "21"),
    baixa("B-1", "Cancelamento", "2026-12-08", 80, "22"),
  ]);
});

afterAll(async () => {
  const empresas = [fx.ids.empresaA, fx.ids.empresaB];
  await getDb().delete(lancamento).where(inArray(lancamento.empresaId, empresas));
  await getDb().delete(integracao).where(inArray(integracao.empresaId, empresas));
  await fx?.cleanup();
  await getPool().end();
});

const f = (extra: Record<string, unknown> = {}): FiltrosAPagar => filtrosAPagarSchema.parse(extra);
const resumo = (l: ListaContas) => l.contas.map((c) => [c.documento, c.data, c.valor / 100]);

describe("contas a pagar", () => {
  it("totais e prazos: tudo o que está em aberto, separando previsão, vencidas e o que fica fora do custo", async () => {
    const d = await carregarContasAPagar(fx.ctx.empresaA, f(), HOJE);
    expect(d.totais).toEqual({ vencidas: 100_00, comNota: 880_00, previsao: 300_00, total: 1180_00, foraDoCusto: 500_00 });
    expect(Object.fromEntries(d.prazos.faixas.map((x) => [x.faixa, [x.efetivo / 100, x.previsao / 100]]))).toEqual({
      vencidas: [100, 0], ate30: [700, 0], ate45: [0, 0], ate60: [0, 300], ate90: [0, 0], ate120: [0, 0], mais120: [70, 0],
    });
    expect(d.prazos.semVencimento).toBe(10_00);
  });

  it("a parcela gravada em várias linhas volta a ser uma conta só", async () => {
    const { lista } = await carregarContasAPagar(fx.ctx.empresaA, f(), HOJE);
    expect(resumo(lista)).toEqual([["NF-1-1", "2026-12-10", 100], ["NF-3-1", "2026-12-30", 500], ["NF-1-2", "2027-01-05", 200]]);
    expect(lista).toMatchObject({ total: 3, soma: 800_00, pagina: 1, totalPaginas: 1 });
    expect(lista.contas[0]).toMatchObject({ contraparte: "Fornecedor 1/1", referente: "Cimento", outros: 1, obraCodigo: "A-1", etapa: null });
    expect(lista.contas[2]).toMatchObject({ referente: "Estacas", outros: 0, etapa: "Fundação", isPrevisao: false });
    expect(lista.contas[1]!.classe).toBe("devolucao_socio");
  });

  it("filtros: unidade mostra só a parte dela; tipo, etapa, busca e prazo recortam", async () => {
    const obra = fx.obraId["A-1"];
    const deUnidade = await carregarContasAPagar(fx.ctx.empresaA, f({ obra, unidade: "101/1" }), HOJE);
    expect(resumo(deUnidade.lista)).toEqual([["NF-1-2", "2027-01-05", 150]]);
    expect(deUnidade.totais.total).toBe(150_00);
    expect(deUnidade.opcoes.unidades.map((u) => u.nome)).toEqual(["Torre A", "Torre B"]);
    expect(deUnidade.opcoes.etapas.map((e) => e.nome)).toEqual(["Fundação"]);

    const listar = async (extra: Record<string, unknown>) => resumo((await carregarContasAPagar(fx.ctx.empresaA, f(extra), HOJE)).lista).map((l) => l[0]);
    expect(await listar({ tipo: "previsao", prazo: "todas" })).toEqual(["NF-2-1"]);
    expect(await listar({ obra, etapa: fundacao, prazo: "todas" })).toEqual(["NF-1-2"]);
    expect(await listar({ obra, etapa: "sem", prazo: "todas" })).toEqual(["NF-1-1", "NF-3-1", "NF-2-1", null]);
    expect(await listar({ q: "estaca" })).toEqual(["NF-1-2"]);
    expect(await listar({ q: "100%" })).toEqual([]);
    expect(await listar({ prazo: "mais120" })).toEqual(["NF-5-1"]);
    expect(await listar({ prazo: "vencidas" })).toEqual(["NF-1-1"]);
  });

  it("o alto das colunas escolhe fornecedor e item, e o item mostra só a parte dele", async () => {
    const tudo = await carregarContasAPagar(fx.ctx.empresaA, f({ prazo: "todas" }), HOJE);
    expect(tudo.nomes.referente.map((n) => n.nome)).toEqual(expect.arrayContaining(["Cimento", "Equipamentos", "Estacas"]));
    expect(tudo.nomes.fornecedor.some((n) => n.nome === "Fornecedor 6/1")).toBe(false);

    const item = await carregarContasAPagar(fx.ctx.empresaA, f({ prazo: "todas", referente: ["Estacas"] }), HOJE);
    expect(resumo(item.lista)).toEqual([["NF-1-2", "2027-01-05", 200]]);
    expect(item.totais.total).toBe(1180_00);
    expect(item.nomes.fornecedor.map((n) => n.nome)).toEqual(["Fornecedor 1/2"]);

    const fornecedor = await carregarContasAPagar(fx.ctx.empresaA, f({ prazo: "todas", fornecedor: ["Fornecedor 1/1"] }), HOJE);
    expect(resumo(fornecedor.lista)).toEqual([["NF-1-1", "2026-12-10", 100]]);
    expect(fornecedor.nomes.referente.map((n) => n.nome).sort()).toEqual(["Cimento", "Equipamentos"]);

    const ordem = await carregarContasAPagar(fx.ctx.empresaA, f({ prazo: "todas", ordem: "-valor" }), HOJE);
    expect(ordem.lista.contas.map((c) => c.valor / 100)).toEqual([500, 300, 200, 100, 70, 10]);
  });

  it("unidade e etapa que sobraram de outra obra na URL não filtram nada", async () => {
    const d = await carregarContasAPagar(fx.ctx.empresaA, f({ obra: fx.obraId["A-2"], unidade: "101/1", etapa: fundacao, prazo: "todas" }), HOJE);
    expect(d.filtros).toMatchObject({ unidade: undefined, etapa: undefined });
    expect(resumo(d.lista)).toEqual([["NF-5-1", "2027-12-01", 70]]);
  });

  it("página além do fim volta para a última", async () => {
    expect((await carregarContasAPagar(fx.ctx.empresaA, f({ pagina: 99 }), HOJE)).lista).toMatchObject({ pagina: 1, total: 3 });
  });
});

describe("contas pagas", () => {
  it("só o que saiu do caixa, por data de pagamento; a baixa sem pagamento aparece à parte", async () => {
    const d = await carregarContasPagas(fx.ctx.empresaA, resolverPagas({}, HOJE), HOJE);
    // Do orçado só entra o custo da A-1 (1.000 + 400 + 75): os 1.000 da A-2 não têm orçamento para comparar.
    expect(d.totais).toEqual({ pago: 3075_00, foraDoCusto: 600_00, orcado: 10_000_00, doOrcado: 1475_00, doMes: 675_00, doMesAnterior: 400_00 });
    expect(resumo(d.lista)).toEqual([["NF-7-1", "2026-12-15", 25], ["NF-9-1", "2026-12-05", 600], ["NF-7-1", "2026-12-03", 50]]);
    expect(d.meses).toHaveLength(12);
    expect(d.meses.filter((m) => m.valor !== 0).map((m) => [m.mes, m.valor / 100])).toEqual([["2026-01", 2000], ["2026-11", 400], ["2026-12", 675]]);
    expect(d.foraDaSoma).toEqual([{ tipo: "Cancelamento", quantidade: 1, valor: 120_00 }]);
  });

  it("outro mês traz as contas e as baixas dele", async () => {
    const d = await carregarContasPagas(fx.ctx.empresaA, resolverPagas({ mes: "2026-11" }, HOJE), HOJE);
    expect(resumo(d.lista)).toEqual([["NF-8-1", "2026-11-20", 400]]);
    expect(d.foraDaSoma).toEqual([{ tipo: "Substituição", quantidade: 1, valor: 5_00 }]);
    // Do primeiro pagamento até hoje, do mais novo para o mais antigo.
    expect([d.mesesDisponiveis[0], d.mesesDisponiveis.at(-1), d.mesesDisponiveis.length]).toEqual(["2026-12", "2026-01", 12]);
    const antigo = await carregarContasPagas(fx.ctx.empresaA, resolverPagas({ mes: "1999-02" }, HOJE), HOJE);
    expect([antigo.mesesDisponiveis.length, antigo.mesesDisponiveis.at(-1)]).toEqual([61, "1999-02"]);
  });
});

describe("isolamento", () => {
  it("cada perfil vê só as contas do que acompanha", async () => {
    const total = async (quem: keyof TenantFixture["ctx"], extra = {}) => (await carregarContasAPagar(fx.ctx[quem], f(extra), HOJE)).totais.total / 100;
    expect(await total("clienteA")).toBe(1110); // só a obra A-1
    expect(await total("empresaB")).toBe(1000);
    expect(await total("semVinculo")).toBe(0);

    const pagas = async (quem: keyof TenantFixture["ctx"]) => {
      const d = await carregarContasPagas(fx.ctx[quem], resolverPagas({}, HOJE), HOJE);
      return [d.totais.doMes / 100, d.foraDaSoma.map((b) => b.valor / 100)];
    };
    expect(await pagas("clienteA")).toEqual([675, [120]]);
    expect(await pagas("empresaB")).toEqual([5000, [80]]);
    expect(await pagas("semVinculo")).toEqual([0, []]);
  });

  it("pedir pela URL a obra ou a empresa de outro não traz contas nem nomes", async () => {
    for (const extra of [{ obra: fx.obraId["B-1"] }, { empresa: fx.ids.empresaB }]) {
      const d = await carregarContasAPagar(fx.ctx.empresaA, f({ ...extra, prazo: "todas" }), HOJE);
      expect(d.totais.total).toBe(0);
      expect(d.lista.contas).toEqual([]);
      expect(d.opcoes.obras.map((o) => o.codigo)).toEqual(["A-1", "A-2"]);
      expect(d.opcoes.unidades).toEqual([]);
      expect(d.nomes).toEqual({ fornecedor: [], referente: [] });
      const pagas = await carregarContasPagas(fx.ctx.empresaA, resolverPagas(extra, HOJE), HOJE);
      expect([pagas.totais.pago, pagas.foraDaSoma, pagas.nomes]).toEqual([0, [], { fornecedor: [], referente: [] }]);
    }
  });
});

it("o relatório traz as mesmas contas da tela, sem paginar", async () => {
  const filtros = f({ prazo: "todas" });
  const tela = await carregarContasAPagar(fx.ctx.empresaA, filtros, HOJE);
  const arquivo = await contasParaExportar(fx.ctx.empresaA, { tela: "a_pagar", filtros, hoje: HOJE });
  expect(arquivo).toMatchObject({ total: 6, soma: 1180_00, excedeLimite: false });
  expect(resumo(arquivo)).toEqual(resumo(tela.lista));
});

describe("relatório em Excel e PDF", () => {
  const montar = async (quem: keyof TenantFixture["ctx"], pedido: Parameters<typeof montarRelatorioDeContas>[1], limite = 100) => montarRelatorioDeContas(fx.ctx[quem], pedido, HOJE, limite);

  it("a pagar: totais e quadro da tela, e os filtros por nome", async () => {
    const r = await montar("empresaA", { tela: "a_pagar", filtros: f({ obra: fx.obraId["A-1"], unidade: "101/1", etapa: fundacao, tipo: "nota", prazo: "todas" }) });
    if (!r.ok) throw new Error("devia montar");
    expect(r.relatorio).toMatchObject({ titulo: "Contas a pagar", filtroDaLista: "Todas em aberto", soma: 150_00 });
    expect(Object.fromEntries(r.relatorio.filtros.map((x) => [x.rotulo, x.valor]))).toEqual({
      Empresa: `Empresa A ${fx.tag}`, Obra: "A-1 Obra A1", Unidade: "Torre A", Etapa: "Fundação", Tipo: "Com nota", "Contas listadas": "Todas em aberto",
    });
    expect(r.relatorio.resumo).toContainEqual({ rotulo: "Total em aberto", valor: 150_00 });
    expect(r.relatorio.quadro.linhas.filter((l) => l.valores.some(Boolean))).toEqual([{ rotulo: expect.any(String), valores: [150_00, 0] }]);
  });

  it("pagas: o mês pedido, com o que ficou fora da soma", async () => {
    const r = await montar("empresaA", { tela: "pagas", filtros: resolverPagas({ mes: "2026-11" }, HOJE) });
    if (!r.ok) throw new Error("devia montar");
    expect(r.relatorio).toMatchObject({ titulo: "Contas pagas", filtroDaLista: "Pagamentos de novembro de 2026", soma: 400_00, foraDaSoma: [{ tipo: "Substituição", quantidade: 1, valor: 5_00 }] });
    expect(r.relatorio.resumo[0]).toEqual({ rotulo: "Pago em novembro de 2026", valor: 400_00 });
  });

  it("o arquivo leva o mesmo recorte das colunas", async () => {
    const r = await montar("empresaA", { tela: "a_pagar", filtros: f({ prazo: "2027-01-01..2027-01-31", referente: ["Estacas"] }) });
    if (!r.ok) throw new Error("devia montar");
    expect(r.relatorio.filtroDaLista).toBe("Vencimento de 01/01/2027 a 31/01/2027");
    expect(r.relatorio.contas.map((c) => [c.documento, c.valor / 100])).toEqual([["NF-1-2", 200]]);
    expect(r.relatorio.filtros).toContainEqual({ rotulo: "Referente a", valor: "Estacas" });
  });

  it("acima do limite não monta nada: só diz quantas são", async () => {
    const pedido = { tela: "a_pagar", filtros: f({ prazo: "todas" }) } as const;
    expect(await montar("empresaA", pedido, 5)).toEqual({ ok: false, total: 6 });
    expect((await montar("empresaA", pedido, 6)).ok).toBe(true);
  });

  it("obra de outra empresa sai vazia e sem o nome dela", async () => {
    const r = await montar("empresaA", { tela: "a_pagar", filtros: f({ obra: fx.obraId["B-1"], prazo: "todas" }) });
    if (!r.ok) throw new Error("devia montar");
    expect([r.relatorio.contas, r.relatorio.soma]).toEqual([[], 0]);
    expect(JSON.stringify(r.relatorio)).not.toContain("Obra B1");
    expect(r.relatorio.filtros).toContainEqual({ rotulo: "Obra", valor: "(não disponível)" });
  });
});
