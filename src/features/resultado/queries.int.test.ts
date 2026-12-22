import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTenantFixture, type TenantFixture } from "@/test/fixtures";
import { getDb, getPool } from "@/server/db/client";
import { withScope } from "@/server/db/scope";
import { categoria, compromisso, compromissoApropriacao, etapa, integracao, lancamento, lancamentoApropriacao, orcamento, orcamentoItem } from "@/server/db/schema";
import type { AppContext } from "@/features/auth/context";
import { comprometido, custoNoFim, somar } from "./calculos";
import { SEM_ETAPA } from "./constantes";
import { edtSql, normalizarEdt } from "./edt";
import { filtrosOrcamentoSchema } from "./filtros";
import { ITENS_POR_PAGINA, carregarOrcamento, orcamentoParaExportar } from "./orcamento";
import { documentosDaLinha, linhasDoOrcamento, obrasVisiveis, somasPorEtapa, somasPorUnidade, unidadesDaObra } from "./queries";

let fx: TenantFixture;
let integracaoId: string;
let seguros: string;
const etapas: Record<string, string> = {};

type Apropriacao = { un?: string; item: string; nome?: string; valor: number };

/** Lança um custo do ERP (valores em reais, para a conta caber no papel). */
async function custo(titulo: string, valor: number, extra: Partial<typeof lancamento.$inferInsert> = {}, apropriado: Apropriacao[] = []) {
  const [l] = await getDb()
    .insert(lancamento)
    .values({
      empresaId: fx.ids.empresaA,
      obraId: fx.obraId["A-1"],
      categoriaId: fx.categoriaId.A,
      tipo: "custo",
      situacao: "realizado",
      valorCentavos: valor * 100,
      dataCompetencia: "2026-02-01",
      dataVencimento: "2026-03-10",
      dataLiquidacao: extra.situacao === "a_realizar" ? null : "2026-03-05",
      titulo,
      parcela: "1",
      contraparte: `Fornecedor ${titulo}`,
      documento: `NF ${titulo}`,
      origem: "erp",
      integracaoId,
      ...extra,
    })
    .returning({ id: lancamento.id });
  if (apropriado.length > 0) {
    await getDb().insert(lancamentoApropriacao).values(
      apropriado.map((a) => ({
        empresaId: fx.ids.empresaA,
        obraId: fx.obraId["A-1"],
        lancamentoId: l!.id,
        unidadeCodigo: a.un ?? "",
        unidadeNome: a.un === "101/1" ? "Torre A" : a.un === "101/2" ? "Torre B" : null,
        itemCodigo: a.item,
        itemNome: a.nome ?? null,
        valorCentavos: a.valor * 100,
      })),
    );
  }
}

/** Compra em aberto: de cada fatia, o que falta (`saldo`) e a parte que soma no comprometido (`conta`). */
async function compra(numero: string, tipo: "pedido" | "contrato", fatias: { un?: string; item: string; saldo: number; conta: number }[]) {
  const total = (campo: "saldo" | "conta") => fatias.reduce((s, f) => s + f[campo], 0) * 100;
  const base = { empresaId: fx.ids.empresaA, obraId: fx.obraId["A-1"] };
  const [c] = await getDb()
    .insert(compromisso)
    .values({ ...base, integracaoId, obraOrigem: "101", tipo, idOrigem: numero, numero, fornecedor: `Fornecedor ${numero}`, descricao: `Compra ${numero}`, prazo: "2026-04-20", situacao: "autorizado", valorCentavos: total("saldo"), saldoCentavos: total("saldo"), contaCentavos: total("conta") })
    .returning({ id: compromisso.id });
  await getDb().insert(compromissoApropriacao).values(fatias.map((f) => ({ ...base, compromissoId: c!.id, unidadeCodigo: f.un ?? "", itemCodigo: f.item, saldoCentavos: f.saldo * 100, contaCentavos: f.conta * 100 })));
}

beforeAll(async () => {
  fx = await createTenantFixture();
  const db = getDb();
  const empresaId = fx.ids.empresaA;
  const obraId = fx.obraId["A-1"];
  await db.delete(lancamento).where(sql`${lancamento.id} in (${fx.lancamentoId["A-1"]}, ${fx.lancamentoId["A-2"]})`);
  const [i] = await db.insert(integracao).values({ empresaId, erp: "sienge", nome: "S", endereco: fx.tag }).returning({ id: integracao.id });
  integracaoId = i!.id;
  const [s] = await db.insert(categoria).values({ empresaId, nome: "Seguros", grupo: "outros", natureza: "despesa" }).returning({ id: categoria.id });
  seguros = s!.id;

  for (const [codigo, nome, natureza] of [["01", "Fundação", "direto"], ["02", "Estrutura", "direto"], ["09", "Administração local", "indireto"]] as const) {
    const [e] = await db.insert(etapa).values({ empresaId, obraId, codigo, nome, natureza }).returning({ id: etapa.id });
    etapas[codigo] = e!.id;
  }

  // Orçamento do ERP: o resumo por etapa e os mesmos valores detalhados em itens (não podem somar duas vezes).
  const erp = { empresaId, obraId, versao: 2, origem: "erp" as const };
  await db.insert(orcamento).values([
    { ...erp, etapaId: etapas["01"], categoriaId: fx.categoriaId.A, valorPrevistoCentavos: 1000_00, idOrigem: `${integracaoId}:bud:101:v2:01:material` },
    { ...erp, etapaId: etapas["02"], categoriaId: fx.categoriaId.A, valorPrevistoCentavos: 9000_00, idOrigem: `${integracaoId}:bud:101:v2:02:material` },
    { ...erp, etapaId: etapas["09"], categoriaId: fx.categoriaId.A, valorPrevistoCentavos: 2000_00, idOrigem: `${integracaoId}:bud:101:v2:09:material` },
    // Outra obra do ERP na mesma obra do EVCO, ainda sem os itens: vale o resumo dela.
    { ...erp, etapaId: etapas["01"], categoriaId: fx.categoriaId.A, valorPrevistoCentavos: 70_00, idOrigem: `${integracaoId}:bud:102:v2:01:material` },
    // Linha manual, fora de etapa: a natureza vem da categoria.
    { empresaId, obraId, categoriaId: seguros, valorPrevistoCentavos: 500_00 },
  ]);
  const item = (un: string, codigo: string, itemOrigem: string, descricao: string, valor: number, extra: object = {}) => ({
    ...erp,
    unidadeCodigo: un,
    unidadeNome: un === "101/1" ? "Torre A" : un === "101/2" ? "Torre B" : null,
    codigo,
    itemOrigem,
    descricao,
    valorOrcadoCentavos: valor * 100,
    idOrigem: `${integracaoId}:item:101:v2:${un}:${itemOrigem}`,
    ...extra,
  });
  await db.insert(orcamentoItem).values([
    item("101/1", "02", "20", "Estrutura", 5000, { agrupador: true }),
    item("101/1", "01.001", "11", "Estacas", 1000),
    item("101/1", "02.001", "21", "Concreto usinado", 5000),
    item("101/2", "02.001", "21", "Concreto usinado", 4000),
    item("", "09.001", "91", "Engenheiro residente", 2000),
    item("101/1", "01.001", "11-velho", "Estacas", 999_999, { vigente: false }),
  ]);

  await custo("1", 600, {}, [{ un: "101/1", item: "11", valor: 600 }]); // pelo número do item
  await custo("2", 900, { situacao: "a_realizar" }, [{ un: "101/1", item: "1.001", valor: 900 }]); // pela EDT sem máscara
  await custo("3", 1000, {}, [{ un: "101/1", item: "21", valor: 600 }, { un: "101/2", item: "02.001", valor: 400 }]);
  await custo("4", 300, { situacao: "a_realizar", isPrevisao: true }, [{ un: "101/1", item: "02.001", valor: 300 }]);
  await custo("5", 700, { categoriaId: seguros }); // sem apropriação: despesa pela categoria
  await custo("6", 250); // sem apropriação: direto, sem etapa
  await custo("7", 5000, { classe: "devolucao_socio" });
  await custo("8", 9000, { tipo: "receita" });
  await custo("9", 400, {}, [{ un: "101/1", item: "02.777", nome: "Escoramento extra", valor: 400 }]); // item que não está no orçamento
  // O mesmo título em duas linhas (o ERP divide por categoria).
  await custo("10", 100, {}, [{ un: "101/1", item: "21", valor: 100 }]);
  await custo("10", 50, { categoriaId: seguros }, [{ un: "101/1", item: "21", valor: 50 }]);

  // Compras: pelo número do item, pela EDT e por item que não está no orçamento; o que já está previsto não soma de novo.
  await compra("PC 1", "pedido", [{ un: "101/1", item: "21", saldo: 500, conta: 500 }, { un: "101/2", item: "02.001", saldo: 250, conta: 0 }]);
  await compra("CT 2", "contrato", [{ un: "101/1", item: "2.1", saldo: 700, conta: 200 }, { un: "101/2", item: "02.888", saldo: 90, conta: 90 }, { un: "", item: "09.001", saldo: 60, conta: 60 }]);
  await compra("PC 3", "pedido", [{ un: "101/2", item: "", saldo: 40, conta: 40 }]);

  // A-2: dados digitados, com subetapa e sem itens.
  const a2 = { empresaId, obraId: fx.obraId["A-2"] };
  const [raiz] = await db.insert(etapa).values({ ...a2, codigo: "1", nome: "Raiz" }).returning({ id: etapa.id });
  const [filha] = await db.insert(etapa).values({ ...a2, codigo: "1.1", nome: "Filha", paiId: raiz!.id }).returning({ id: etapa.id });
  Object.assign(etapas, { raiz: raiz!.id, filha: filha!.id });
  await db.insert(orcamento).values([
    { ...a2, etapaId: raiz!.id, categoriaId: fx.categoriaId.A, valorPrevistoCentavos: 800_00 },
    { ...a2, etapaId: filha!.id, categoriaId: fx.categoriaId.A, valorPrevistoCentavos: 200_00 },
  ]);
  const manual = { ...a2, origem: "manual" as const, integracaoId: null, titulo: null, parcela: null };
  await custo("", 150, { ...manual, etapaId: filha!.id });
  await custo("", 100, { ...manual, etapaId: raiz!.id, situacao: "a_realizar" });
});

afterAll(async () => {
  await getDb().delete(lancamento).where(sql`${lancamento.empresaId} = ${fx.ids.empresaA}`);
  await getDb().delete(integracao).where(sql`${integracao.id} = ${integracaoId}`);
  await fx?.cleanup();
  await getPool().end();
});

const A1 = () => ({ obraId: fx.obraId["A-1"] });
const como = <T,>(ctx: AppContext, fn: Parameters<typeof withScope<T>>[1]) => withScope(ctx, fn);
/** [orçado, pago, a pagar, previsão, pedidos e contratos] */
const reais = (s: { orcado: number; pago: number; aPagar: number; previsao: number; pedidos: number }) => [s.orcado / 100, s.pago / 100, s.aPagar / 100, s.previsao / 100, s.pedidos / 100];

describe("orçado × comprometido × pago", () => {
  it("por etapa e natureza, sem somar o orçamento duas vezes nem o que está fora da margem", async () => {
    const etapasDaObra = await como(fx.ctx.empresaA, (tx) => somasPorEtapa(tx, fx.ctx.empresaA, A1()));
    const mapa = Object.fromEntries(etapasDaObra.map((e) => [`${e.natureza} ${e.codigo ?? "sem"}`, reais(e)]));
    expect(mapa).toEqual({
      "direto 01": [1070, 600, 900, 0, 0],
      "direto 02": [9000, 1550, 300, 300, 500 + 200 + 90],
      "indireto 09": [2000, 0, 0, 0, 60],
      "despesa sem": [500, 700, 0, 0, 0],
      "direto sem": [0, 250, 0, 0, 40],
    });
    // 01 passa do orçado (1.500); 990 sem etapa cabem no que ainda não foi comprometido.
    expect(custoNoFim(etapasDaObra)).toBe((1500 + 9000 + 2000 + 500) * 100);
  });

  it("itens da etapa por unidade; item fora do orçamento aparece com orçado zero", async () => {
    const linhas = await como(fx.ctx.empresaA, (tx) => linhasDoOrcamento(tx, fx.ctx.empresaA, { ...A1(), etapa: etapas["02"]! }, "direto"));
    expect(linhas.map((x) => [x.linha, x.codigo, x.nome, x.unidadeNome, ...reais(x)]).sort()).toEqual([
      ["i:101/1:2.1", "02.001", "Concreto usinado", "Torre A", 5000, 750, 300, 300, 700],
      ["i:101/1:2.777", "02.777", "Escoramento extra", "Torre A", 0, 400, 0, 0, 0],
      ["i:101/2:2.1", "02.001", "Concreto usinado", "Torre B", 4000, 400, 0, 0, 0],
      ["i:101/2:2.888", "02.888", "Item 02.888", "Torre B", 0, 0, 0, 0, 90],
    ]);
  });

  it("pedido sem item do orçamento fica numa linha só dele, com o nome da unidade", async () => {
    const linhas = await como(fx.ctx.empresaA, (tx) => linhasDoOrcamento(tx, fx.ctx.empresaA, { ...A1(), etapa: SEM_ETAPA }, "direto"));
    expect(linhas.filter((x) => x.pedidos > 0).map((x) => [x.linha, x.codigo, x.nome, x.unidadeNome, ...reais(x)])).toEqual([["p:101/2", null, "Pedidos e contratos sem item", "Torre B", 0, 0, 0, 0, 40]]);
  });

  it("por unidade, e filtrando por uma", async () => {
    const porUnidade = await como(fx.ctx.empresaA, (tx) => somasPorUnidade(tx, fx.ctx.empresaA, A1()));
    expect(Object.fromEntries(porUnidade.map((u) => [u.nome, reais(u)]))).toEqual({
      "Torre A": [6000, 1750, 1200, 300, 700],
      "Torre B": [4000, 400, 0, 0, 130],
      "Sem unidade": [2000 + 500 + 70, 950, 0, 0, 60],
    });
    const daTorreB = await como(fx.ctx.empresaA, (tx) => somasPorEtapa(tx, fx.ctx.empresaA, { ...A1(), unidade: "101/2" }));
    expect(daTorreB.map((e) => [e.codigo, ...reais(e)]).sort()).toEqual([[null, 0, 0, 0, 0, 40], ["02", 4000, 400, 0, 0, 90]]);
    expect(await como(fx.ctx.empresaA, (tx) => unidadesDaObra(tx, fx.ctx.empresaA, fx.obraId["A-1"]))).toEqual([
      { codigo: "101/1", nome: "Torre A" },
      { codigo: "101/2", nome: "Torre B" },
    ]);
  });

  it("composição do item: valor cheio do documento e a parte que entra nele", async () => {
    const r = await como(fx.ctx.empresaA, (tx) =>
      documentosDaLinha(tx, fx.ctx.empresaA, A1(), { linha: "i:101/1:2.1", etapa: etapas["02"]!, natureza: "direto" }),
    );
    expect(r.total).toBe(5);
    expect(r.documentos.map((d) => [d.documento, d.contaComo, d.data, d.cheio / 100, d.entra / 100]).sort()).toEqual([
      ["CT 2", "contrato", "2026-04-20", 350, 200], // dos 850 que faltam medir, 500 já estão no contas a pagar
      ["NF 10", "pago", "2026-03-05", 150, 150],
      ["NF 3", "pago", "2026-03-05", 1000, 600],
      ["NF 4", "previsao", "2026-03-10", 300, 300],
      ["PC 1", "pedido", "2026-04-20", 500, 500],
    ]);
    expect(r.documentos.find((d) => d.documento === "PC 1")).toMatchObject({ contraparte: "Fornecedor PC 1", descricao: "Compra PC 1", titulo: null });
  });

  it("compra que já está inteira no contas a pagar não aparece na composição", async () => {
    const r = await como(fx.ctx.empresaA, (tx) => documentosDaLinha(tx, fx.ctx.empresaA, A1(), { linha: "i:101/2:2.1", etapa: etapas["02"]!, natureza: "direto" }));
    expect(r.documentos.map((d) => d.documento)).toEqual(["NF 3"]);
  });

  it("dados digitados: subetapa e categoria no lugar dos itens", async () => {
    const r = { obraId: fx.obraId["A-2"] };
    const daObra = await como(fx.ctx.empresaA, (tx) => somasPorEtapa(tx, fx.ctx.empresaA, r));
    expect(daObra.map((e) => [e.codigo, ...reais(e)])).toEqual([["1", 1000, 150, 100, 0, 0]]);
    const linhas = await como(fx.ctx.empresaA, (tx) => linhasDoOrcamento(tx, fx.ctx.empresaA, { ...r, etapa: etapas.raiz! }, "direto"));
    expect(linhas.map((x) => [x.nome, ...reais(x)]).sort()).toEqual([
      ["Cimento", 800, 0, 100, 0, 0],
      ["Filha", 200, 150, 0, 0, 0],
    ]);
  });
});

describe("tela do Orçamento", () => {
  const f = (extra: Record<string, unknown> = {}) => filtrosOrcamentoSchema.parse({ obra: fx.obraId["A-1"], ...extra });
  const abrir = async (extra: Record<string, unknown> = {}) => (await carregarOrcamento(fx.ctx.empresaA, f(extra))).dados!;

  it("abre na etapa que mais passou do orçado; os itens somam a etapa e as etapas somam a obra", async () => {
    const d = await abrir();
    expect(reais(d.total)).toEqual([12_570, 3_100, 1_200, 300, 890]);
    expect(d.aberta).toMatchObject({ natureza: "direto", etapa: etapas["01"], pagina: 1, totalPaginas: 1 });
    expect(reais(somar(d.aberta!.itens))).toEqual([1070, 600, 900, 0, 0]);
    expect(d.composicao).toBeNull();
    expect((await abrir({ aberta: "nenhuma" })).aberta).toBeNull();
  });

  it("os documentos do item somam o comprometido dele; item que não é da etapa aberta não abre", async () => {
    const d = await abrir({ aberta: `direto:${etapas["02"]}`, item: "i:101/1:2.1" });
    expect(d.composicao).toMatchObject({ linha: "i:101/1:2.1", total: 5 });
    expect(d.composicao!.documentos.reduce((s, x) => s + x.entra, 0)).toBe((750 + 300 + 700) * 100);
    expect(comprometido(d.aberta!.itens.find((i) => i.linha === "i:101/1:2.1")!)).toBe((750 + 300 + 700) * 100);
    expect((await abrir({ aberta: `direto:${etapas["01"]}`, item: "i:101/1:2.1" })).composicao).toBeNull();
  });

  it("filtra por unidade e por tipo de custo; ver por unidade soma o mesmo total", async () => {
    expect(reais((await abrir({ unidade: "101/2" })).total)).toEqual([4000, 400, 0, 0, 130]);
    expect((await abrir({ custo: "indireto" })).etapas.map((e) => [e.codigo, ...reais(e)])).toEqual([["09", 2000, 0, 0, 0, 60]]);
    const d = await abrir({ ver: "unidade" });
    expect([d.porUnidade!.map((u) => u.nome), d.aberta]).toEqual([["Torre A", "Torre B", "Sem unidade"], null]);
    expect(somar(d.porUnidade!)).toEqual(d.total);
  });

  it("unidade e etapa que sobraram de outra obra na URL não filtram nada", async () => {
    const d = await abrir({ obra: fx.obraId["A-2"], unidade: "101/1", aberta: `direto:${etapas["02"]}` });
    expect(d.filtros.unidade).toBeUndefined();
    expect(reais(d.total)).toEqual([1000, 150, 100, 0, 0]);
    expect(d.aberta!.etapa).toBe(etapas.raiz);
  });

  it("etapa com muitos itens sai em páginas; a que passa do fim vira a última", async () => {
    const nome = `Item de volume ${fx.tag}`;
    await getDb().insert(orcamentoItem).values(
      Array.from({ length: ITENS_POR_PAGINA }, (_, i) => ({ empresaId: fx.ids.empresaA, obraId: fx.obraId["A-1"], versao: 2, origem: "erp" as const, codigo: `09.${100 + i}`, descricao: nome, valorOrcadoCentavos: 0, idOrigem: `${integracaoId}:item:101:v2::vol${i}` })),
    );
    try {
      const paginas = [];
      for (const pagina of [1, 2, 99]) paginas.push((await abrir({ aberta: `indireto:${etapas["09"]}`, pagina })).aberta!);
      expect(paginas.map((p) => [p.pagina, p.totalPaginas, p.totalItens, p.itens.length])).toEqual([[1, 2, 101, 100], [2, 2, 101, 1], [2, 2, 101, 1]]);
      expect(paginas[0]!.itens[0]!.nome).toBe("Engenheiro residente");
    } finally {
      await getDb().delete(orcamentoItem).where(eq(orcamentoItem.descricao, nome));
    }
  });

  it("a planilha leva todos os itens de todas as etapas, com os totais da tela", async () => {
    const [tela, planilha] = [await abrir(), (await orcamentoParaExportar(fx.ctx.empresaA, f()))!];
    expect(planilha.total).toEqual(tela.total);
    expect(somar(planilha.itens)).toEqual(tela.total);
    expect(planilha.etapas).toHaveLength(tela.etapas.length);
    const torreB = (await orcamentoParaExportar(fx.ctx.empresaA, f({ unidade: "101/2" })))!;
    expect([torreB.unidade?.nome, torreB.itens.map((i) => i.linha)]).toEqual(["Torre B", ["i:101/2:2.1", "i:101/2:2.888", "p:101/2"]]);
  });

  it("obra que o usuário não enxerga não abre nem vira planilha", async () => {
    for (const quem of ["empresaB", "semVinculo"] as const) {
      const tela = await carregarOrcamento(fx.ctx[quem], f());
      expect([tela.dados, tela.obras.some((o) => o.id === fx.obraId["A-1"])], quem).toEqual([null, false]);
      expect(await orcamentoParaExportar(fx.ctx[quem], f()), quem).toBeNull();
    }
    const cliente = await carregarOrcamento(fx.ctx.clienteA, f({ obra: fx.obraId["A-2"] }));
    expect([cliente.obras.map((o) => o.codigo), cliente.dados]).toEqual([["A-1"], null]);
  });
});

describe("isolamento", () => {
  it("empresa de fora e quem não tem vínculo não leem nada, mesmo pedindo a obra pelo id", async () => {
    for (const quem of ["empresaB", "semVinculo"] as const) {
      const ctx = fx.ctx[quem];
      expect(await como(ctx, (tx) => somasPorEtapa(tx, ctx, A1())), quem).toEqual([]);
      expect(await como(ctx, (tx) => unidadesDaObra(tx, ctx, fx.obraId["A-1"])), quem).toEqual([]);
      expect((await como(ctx, (tx) => documentosDaLinha(tx, ctx, A1(), { linha: "i:101/1:2.1", etapa: etapas["02"]!, natureza: "direto" }))).documentos, quem).toEqual([]);
    }
  });

  it("cliente lê a obra liberada e nenhuma outra da mesma empresa", async () => {
    const ctx = fx.ctx.clienteA;
    expect(await como(ctx, (tx) => somasPorEtapa(tx, ctx, A1()))).toHaveLength(5);
    expect(await como(ctx, (tx) => somasPorEtapa(tx, ctx, { obraId: fx.obraId["A-2"] }))).toEqual([]);
    expect((await como(ctx, (tx) => obrasVisiveis(tx, ctx))).map((o) => o.codigo)).toEqual(["A-1"]);
  });
});

it("a comparação de códigos no banco é a mesma do TypeScript", async () => {
  const codigos = ["01.002.003", "1.002.003", " 10.020 ", "0.1", "00.1", "A.01", "7001", ""];
  const { rows } = await getDb().execute(sql`select x, ${edtSql(sql`x`)} as edt from jsonb_array_elements_text(${JSON.stringify(codigos)}::jsonb) as x`);
  expect(rows.map((r) => r.edt)).toEqual(codigos.map(normalizarEdt));
});
