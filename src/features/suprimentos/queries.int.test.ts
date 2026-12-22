import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resumoObra } from "@/features/obras/service";
import { filtrosPainelGeralSchema } from "@/features/painel/filtros";
import { carregarPainelDaObra, carregarPainelGeral } from "@/features/painel/queries";
import { comprometido, somar } from "@/features/resultado/calculos";
import { SEM_ETAPA } from "@/features/resultado/constantes";
import { filtrosOrcamentoSchema } from "@/features/resultado/filtros";
import { carregarOrcamento, orcamentoParaExportar } from "@/features/resultado/orcamento";
import { somasPorEtapa } from "@/features/resultado/queries";
import { getDb, getPool } from "@/server/db/client";
import { compromisso, compromissoApropriacao, etapa, integracao, lancamento, medicao, obra, orcamentoItem, solicitacaoCompra } from "@/server/db/schema";
import { withScope } from "@/server/db/scope";
import { type TenantFixture, createTenantFixture } from "@/test/fixtures";
import { feitoBps } from "./calculos";
import { filtrosSuprimentosSchema } from "./filtros";
import { TAMANHO_PAGINA, carregarSuprimentos } from "./queries";

let fx: TenantFixture;
let integracaoId: string;
const etapas: Record<string, string> = {};
const ids: Record<string, string> = {};

type Fatia = { un?: string; item: string; saldo: number; conta: number };

/** Compra em aberto (valores em reais): as fatias somam o saldo e a conta dela, como a sincronização grava. */
async function compra(numero: string, fatias: Fatia[], { obraCodigo = "A-1", ...extra }: Partial<typeof compromisso.$inferInsert> & { obraCodigo?: "A-1" | "A-2" } = {}) {
  const base = { empresaId: fx.ids.empresaA, obraId: fx.obraId[obraCodigo] };
  const total = (campo: "saldo" | "conta") => fatias.reduce((s, f) => s + f[campo], 0) * 100;
  const [c] = await getDb()
    .insert(compromisso)
    .values({
      ...base,
      integracaoId,
      obraOrigem: "101",
      tipo: numero.startsWith("CT") ? "contrato" : "pedido",
      idOrigem: numero,
      numero,
      fornecedor: `Fornecedor ${numero}`,
      descricao: `Compra ${numero}`,
      situacao: "autorizado",
      valorCentavos: total("saldo"),
      saldoCentavos: total("saldo"),
      contaCentavos: total("conta"),
      ...extra,
    })
    .returning({ id: compromisso.id });
  ids[numero] = c!.id;
  if (fatias.length > 0) {
    await getDb().insert(compromissoApropriacao).values(fatias.map((f) => ({ ...base, compromissoId: c!.id, unidadeCodigo: f.un ?? "", itemCodigo: f.item, saldoCentavos: f.saldo * 100, contaCentavos: f.conta * 100 })));
  }
}

beforeAll(async () => {
  fx = await createTenantFixture();
  const db = getDb();
  const base = { empresaId: fx.ids.empresaA, obraId: fx.obraId["A-1"] };
  await db.update(obra).set({ suprimentosLidoEm: new Date("2026-03-15T12:00:00Z") }).where(eq(obra.id, fx.obraId["A-1"]));
  const [i] = await db.insert(integracao).values({ empresaId: fx.ids.empresaA, erp: "sienge", nome: "S", endereco: fx.tag }).returning({ id: integracao.id });
  integracaoId = i!.id;
  for (const [codigo, nome] of [["01", "Fundação"], ["02", "Estrutura"]] as const) {
    const [e] = await db.insert(etapa).values({ ...base, codigo, nome, natureza: "direto" }).returning({ id: etapa.id });
    etapas[codigo] = e!.id;
  }
  await db.insert(orcamentoItem).values(
    ([["101/1", "Torre A", "01.001", "11", "Estacas", 1000], ["101/1", "Torre A", "02.001", "21", "Concreto usinado", 5000], ["101/2", "Torre B", "02.001", "21", "Concreto usinado", 4000]] as const).map(([unidadeCodigo, unidadeNome, codigo, itemOrigem, descricao, valor]) => ({
      ...base, versao: 1, origem: "erp" as const, unidadeCodigo, unidadeNome, codigo, itemOrigem, descricao, valorOrcadoCentavos: valor * 100, idOrigem: `${integracaoId}:item:101:v1:${unidadeCodigo}:${itemOrigem}`,
    })),
  );

  // Entregue 250 de 1.000; dos 750 que faltam, 250 já estão no título de previsão.
  await compra("PC 1", [{ un: "101/1", item: "21", saldo: 500, conta: 500 }, { un: "101/2", item: "21", saldo: 250, conta: 0 }], { valorCentavos: 1000_00, iniciado: true, previstoCentavos: 250_00, tituloPrevisao: "41300", data: "2026-02-01", prazo: "2026-04-01" });
  await compra("PC 2", [{ un: "101/1", item: "11", saldo: 100, conta: 0 }], { situacao: "a_autorizar" });
  await compra("PC 3", [{ un: "101/2", item: "", saldo: 40, conta: 40 }], { atrasado: true, iniciado: true, prazo: "2026-03-01", fornecedor: null, fornecedorOrigem: "77" });
  await compra("CT 2", [{ un: "101/1", item: "21", saldo: 600, conta: 100 }, { un: "101/1", item: "11", saldo: 200, conta: 200 }], { valorCentavos: 2000_00, iniciado: true, previstoCentavos: 500_00, duvidaCentavos: 500_00, aLiberarCentavos: 90_00, aditivos: 1, aditivosCentavos: 300_00 });
  await compra("CT 3", [], { valorCentavos: 7000_00, saldoConhecido: false }); // o ERP ainda não disse quanto falta
  await compra("CT 4", [], { valorCentavos: 300_00 }); // todo medido: não falta nada
  await compra("PC 9", [{ un: "", item: "", saldo: 5000, conta: 5000 }], { obraCodigo: "A-2" });
  await db.insert(medicao).values([
    { ...base, compromissoId: ids["CT 2"]!, numero: 1, data: "2026-01-31", valorCentavos: 1200_00, situacao: "autorizado", finalizada: true, titulos: ["41400"] },
    { ...base, compromissoId: ids["CT 2"]!, numero: 2, data: "2026-02-28", valorCentavos: 90_00, aLiberarCentavos: 90_00, situacao: "a_autorizar" },
  ]);
  const solicitacao = (numero: string, item: number, estimadoCentavos: number | null) => ({ ...base, integracaoId, obraOrigem: "101", idOrigem: `${numero}/${item}`, numero, item, descricao: `Material ${numero}/${item}`, quantidade: 2.5, unidadeMedida: "m³", estimadoCentavos, situacao: "autorizado" as const });
  await db.insert(solicitacaoCompra).values([solicitacao("999", 1, 80_00), solicitacao("1000", 2, null), solicitacao("1000", 1, 20_00)]);
});

afterAll(async () => {
  await getDb().delete(lancamento).where(sql`${lancamento.empresaId} = ${fx.ids.empresaA}`);
  await getDb().delete(integracao).where(eq(integracao.id, integracaoId));
  await fx?.cleanup();
  await getPool().end();
});

const f = (extra: Record<string, unknown> = {}) => filtrosSuprimentosSchema.parse({ obra: fx.obraId["A-1"], ...extra });
const abrir = async (extra: Record<string, unknown> = {}) => (await carregarSuprimentos(fx.ctx.empresaA, f(extra))).dados!;
/** [número, falta, entra] em reais. */
const linhas = (p: { linhas: { numero: string; falta: number; entra: number }[] }) => p.linhas.map((c) => [c.numero, c.falta / 100, c.entra / 100]);

describe("tela Suprimentos", () => {
  it("do maior saldo para o menor, sem o que já foi todo entregue ou medido", async () => {
    const d = await abrir();
    expect(linhas(d.pedidos)).toEqual([["PC 1", 750, 500], ["PC 2", 100, 0], ["PC 3", 40, 40]]);
    expect(linhas(d.contratos)).toEqual([["CT 2", 800, 300], ["CT 3", 0, 0]]);
    expect(d.pedidos.linhas.map((c) => [c.fornecedor, c.etapas, c.prazo, feitoBps(c)])).toEqual([
      ["Fornecedor PC 1", ["Estrutura"], "2026-04-01", 2500],
      ["Fornecedor PC 2", ["Fundação"], null, 0],
      ["Fornecedor 77", [], "2026-03-01", 0],
    ]);
    expect(d.contratos.linhas.map((c) => [c.etapas, c.saldoConhecido, feitoBps(c)])).toEqual([[["Estrutura", "Fundação"], true, 6450], [[], false, null]]);
    expect(d.aberta).toBeNull();
  });

  it("o que a tela diz que entra é o que as outras telas somam como pedidos e contratos", async () => {
    const { resumo, unidades } = await abrir();
    expect(resumo.pedido).toEqual({ quantidade: 3, valor: 1140_00, falta: 890_00, aLiberar: 0, atrasados: 1 });
    expect(resumo.contrato).toEqual({ quantidade: 2, valor: 2000_00, falta: 800_00, aLiberar: 90_00, atrasados: 0 });
    expect(resumo.conta).toEqual({ falta: 1690_00, naoAutorizado: 100_00, noContrato: 0, previsto: 750_00, duvida: 500_00, adiantado: 0, entra: 840_00 });
    expect([resumo.semSaldo, resumo.emDuvida]).toEqual([1, ["Fornecedor CT 2"]]);

    const pedidosNasOutras = (r: { unidade?: string; etapa?: string }) => withScope(fx.ctx.empresaA, async (tx) => somar(await somasPorEtapa(tx, fx.ctx.empresaA, { obraId: fx.obraId["A-1"], ...r })).pedidos);
    expect(await pedidosNasOutras({})).toBe(840_00);
    expect(unidades.map((u) => u.nome)).toEqual(["Torre A", "Torre B"]);
    for (const { codigo } of unidades) expect((await abrir({ unidade: codigo })).resumo.conta.entra, codigo).toBe(await pedidosNasOutras({ unidade: codigo }));
  });

  it("o comprometido é o mesmo no Painel geral, no Painel da obra, no Orçamento, na planilha e na ficha da obra", async () => {
    const ctx = fx.ctx.empresaA;
    const obraId = fx.obraId["A-1"];
    const geral = await carregarPainelGeral(ctx, filtrosPainelGeralSchema.parse({}), "2026-03-15");
    const daObra = await carregarPainelDaObra(ctx, obraId, "2026-03-15");
    const pedido = filtrosOrcamentoSchema.parse({ obra: obraId });
    const [orcamento, porUnidade, planilha] = [await carregarOrcamento(ctx, pedido), await carregarOrcamento(ctx, { ...pedido, ver: "unidade" }), await orcamentoParaExportar(ctx, pedido)];
    const ficha = await resumoObra(ctx, obraId);

    // 1.000 já pagos (da obra de teste) + 840 de pedidos e contratos.
    const esperado = 1840_00;
    expect({
      geral: comprometido(geral.obras.find((o) => o.obra.id === obraId)!.soma),
      daObra: comprometido(somar(daObra.dados!.etapas)),
      orcamento: comprometido(orcamento.dados!.total),
      porUnidade: comprometido(somar(porUnidade.dados!.porUnidade!)),
      planilha: comprometido(planilha!.total),
      itensDaPlanilha: comprometido(somar(planilha!.itens)),
      ficha: ficha.custoComprometidoCentavos,
    }).toEqual({ geral: esperado, daObra: esperado, orcamento: esperado, porUnidade: esperado, planilha: esperado, itensDaPlanilha: esperado, ficha: esperado });
    expect(ficha).toMatchObject({ orcamentoCentavos: 10_000_00, custoRealizadoCentavos: 1000_00, comSuprimentos: true });
    expect((await resumoObra(ctx, fx.obraId["A-2"])).comSuprimentos).toBe(false);
  });

  it("com filtro, mostra só a parte da unidade ou da etapa; a compra sem saldo não é de nenhuma", async () => {
    const torreB = await abrir({ unidade: "101/2" });
    expect([linhas(torreB.pedidos), linhas(torreB.contratos), torreB.resumo.semSaldo]).toEqual([[["PC 1", 250, 0], ["PC 3", 40, 40]], [], 0]);
    expect(torreB.resumo.conta).toMatchObject({ falta: 290_00, previsto: 250_00, entra: 40_00 });
    // O valor da linha continua o do pedido inteiro.
    expect(torreB.pedidos.linhas[0]!.valor).toBe(1000_00);

    const estrutura = await abrir({ etapa: etapas["02"] });
    expect([linhas(estrutura.pedidos), linhas(estrutura.contratos)]).toEqual([[["PC 1", 750, 500]], [["CT 2", 600, 100]]]);
    expect(estrutura.contratos.linhas[0]!.etapas).toEqual(["Estrutura"]);
    expect(linhas((await abrir({ etapa: SEM_ETAPA })).pedidos)).toEqual([["PC 3", 40, 40]]);
    // As solicitações são da obra inteira.
    expect(estrutura.solicitacoes.total).toBe(3);
  });

  it("solicitações: das mais novas para as mais antigas, com o total estimado e quantas ficam fora dele", async () => {
    const { solicitacoes: s } = await abrir();
    expect(s.linhas.map((i) => [i.numero, i.item, i.estimado])).toEqual([["1000", 1, 20_00], ["1000", 2, null], ["999", 1, 80_00]]);
    expect([s.total, s.estimado, s.semEstimativa]).toEqual([3, 100_00, 1]);
  });
});

describe("pedido ou contrato aberto", () => {
  it("mostra em que itens do orçamento entra e o que já foi medido", async () => {
    const d = await abrir({ aberto: ids["CT 2"] });
    expect(d.aberta).toMatchObject({ id: ids["CT 2"], tituloPrevisao: null, aditivos: 1, aditivosCentavos: 300_00, totalFatias: 2 });
    expect(d.aberta!.fatias.map((x) => [x.linha, x.item, x.unidade, x.etapa, x.natureza, x.falta / 100, x.entra / 100])).toEqual([
      ["i:101/1:2.1", "Concreto usinado", "Torre A", "Estrutura", "direto", 600, 100],
      ["i:101/1:1.1", "Estacas", "Torre A", "Fundação", "direto", 200, 200],
    ]);
    expect(d.aberta!.medicoes.map((m) => [m.numero, m.valor, m.aLiberar, m.titulos])).toEqual([[2, 90_00, 90_00, null], [1, 1200_00, 0, ["41400"]]]);
    expect((await abrir({ aberto: ids["PC 1"] })).aberta).toMatchObject({ tituloPrevisao: "41300", medicoes: [] });
  });

  it("respeita o filtro, e a fatia sem item do orçamento é dita assim", async () => {
    expect((await abrir({ aberto: ids["CT 2"], etapa: etapas["01"] })).aberta!.fatias.map((x) => x.item)).toEqual(["Estacas"]);
    const { fatias } = (await abrir({ aberto: ids["PC 3"] })).aberta!;
    expect(fatias.map((x) => [x.linha, x.item, x.unidade, x.etapa])).toEqual([["p:101/2", null, "Torre B", null]]);
    // Fora do filtro ela não está na lista, então também não abre.
    expect((await abrir({ aberto: ids["PC 3"], unidade: "101/1" })).aberta).toBeNull();
  });

  it("compra sem saldo conhecido abre sem itens; a de outra obra não abre", async () => {
    expect((await abrir({ aberto: ids["CT 3"] })).aberta).toMatchObject({ fatias: [], totalFatias: 0, medicoes: [] });
    const d = await abrir({ aberto: ids["PC 9"] });
    expect([d.aberta, d.filtros.aberto]).toEqual([null, undefined]);
  });

  it("muitos pedidos saem em páginas; o aberto leva à página dele", async () => {
    const db = getDb();
    const base = { empresaId: fx.ids.empresaA, obraId: fx.obraId["A-1"] };
    const criados = await db.insert(compromisso).values(Array.from({ length: TAMANHO_PAGINA }, (_, i) => ({ ...base, integracaoId, obraOrigem: "101", tipo: "pedido" as const, idOrigem: `vol${i}`, numero: `VOL ${i}`, situacao: "autorizado" as const, valorCentavos: 900_00, saldoCentavos: 900_00, contaCentavos: 900_00 }))).returning({ id: compromisso.id });
    await db.insert(compromissoApropriacao).values(criados.map((c) => ({ ...base, compromissoId: c.id, saldoCentavos: 900_00, contaCentavos: 900_00 })));
    try {
      const [p1, p2, p99] = [await abrir(), await abrir({ pedidos: 2 }), await abrir({ pedidos: 99 })];
      expect([p1, p2, p99].map(({ pedidos: p }) => [p.pagina, p.totalPaginas, p.total, p.linhas.length])).toEqual([[1, 2, TAMANHO_PAGINA + 3, TAMANHO_PAGINA], [2, 2, TAMANHO_PAGINA + 3, 3], [2, 2, TAMANHO_PAGINA + 3, 3]]);
      // Os totais são de todas as páginas.
      expect(p1.resumo.pedido.falta).toBe(p2.resumo.pedido.falta);
      expect((await abrir({ aberto: ids["PC 1"] })).pedidos.pagina).toBe(2);
      expect((await abrir({ aberto: ids["CT 2"], pedidos: 2 })).pedidos.pagina).toBe(2);
    } finally {
      await db.delete(compromisso).where(sql`${compromisso.idOrigem} like 'vol%' and ${compromisso.integracaoId} = ${integracaoId}`);
    }
  });
});

describe("isolamento", () => {
  it("quem não enxerga a obra não vê nenhuma compra dela, mesmo pedindo pelo id", async () => {
    for (const quem of ["empresaB", "semVinculo"] as const) {
      const tela = await carregarSuprimentos(fx.ctx[quem], f({ aberto: ids["PC 1"] }));
      expect([tela.dados, tela.obras.some((o) => o.id === fx.obraId["A-1"])], quem).toEqual([null, false]);
    }
  });

  it("o cliente lê a obra liberada e não a outra da mesma empresa", async () => {
    const liberada = await carregarSuprimentos(fx.ctx.clienteA, f());
    expect([liberada.obras.map((o) => o.codigo), liberada.dados!.resumo.conta.entra, liberada.dados!.solicitacoes.total]).toEqual([["A-1"], 840_00, 3]);
    expect((await carregarSuprimentos(fx.ctx.clienteA, f({ obra: fx.obraId["A-2"], aberto: ids["PC 9"] }))).dados).toBeNull();
    // A empresa vê a A-2, que ainda não terminou de ler suprimentos, só com o que é dela.
    expect(linhas((await abrir({ obra: fx.obraId["A-2"] })).pedidos)).toEqual([["PC 9", 5000, 5000]]);
  });
});
