import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AppContext } from "@/features/auth/context";
import { createTenantFixture, type TenantFixture } from "@/test/fixtures";
import { getDb, getPool } from "./client";
import { describeError } from "./migrate";
import {
  auditoria,
  avancoFisico,
  baixaSemPagamento,
  categoria,
  compromisso,
  compromissoApropriacao,
  etapa,
  integracao,
  lancamento,
  lancamentoApropriacao,
  medicao,
  orcamento,
  orcamentoItem,
  solicitacaoCompra,
} from "./schema";
import { withScope } from "./scope";

let fx: TenantFixture;

beforeAll(async () => {
  fx = await createTenantFixture();
});

afterAll(async () => {
  await fx?.cleanup();
  await getPool().end();
});

async function falhaCom(promise: Promise<unknown>, padrao: RegExp) {
  try {
    await promise;
  } catch (error) {
    expect(describeError(error)).toMatch(padrao);
    return;
  }
  throw new Error(`Esperava falha com ${padrao}, mas a operação passou`);
}

const lancamentosVisiveis = async (ctx: AppContext) =>
  (
    await withScope(ctx, (tx) =>
      tx
        .select({ d: lancamento.descricao })
        .from(lancamento)
        .where(inArray(lancamento.id, Object.values(fx.lancamentoId))),
    )
  )
    .map((r) => r.d)
    .sort();

describe("RLS: lançamentos (ligados a obra)", () => {
  it("administrador vê todos", async () => {
    expect(await lancamentosVisiveis(fx.ctx.admin)).toEqual(["lanc A-1", "lanc A-2", "lanc B-1"]);
  });

  it("empresa vê só os da própria empresa", async () => {
    expect(await lancamentosVisiveis(fx.ctx.empresaA)).toEqual(["lanc A-1", "lanc A-2"]);
    expect(await lancamentosVisiveis(fx.ctx.empresaB)).toEqual(["lanc B-1"]);
  });

  it("cliente vê só os da obra liberada", async () => {
    expect(await lancamentosVisiveis(fx.ctx.clienteA)).toEqual(["lanc A-1"]);
  });

  it("sem vínculo não vê nada", async () => {
    expect(await lancamentosVisiveis(fx.ctx.semVinculo)).toEqual([]);
  });

  it("empresa e cliente não escrevem lançamentos", async () => {
    for (const quem of ["empresaA", "clienteA"] as const) {
      await falhaCom(
        withScope(fx.ctx[quem], (tx) =>
          tx.insert(lancamento).values({
            empresaId: fx.ids.empresaA,
            obraId: fx.obraId["A-1"],
            categoriaId: fx.categoriaId.A,
            tipo: "custo",
            valorCentavos: 1,
            dataCompetencia: "2026-02-01",
          }),
        ),
        /row-level security/,
      );
    }
    const alterados = await withScope(fx.ctx.empresaA, (tx) =>
      tx
        .update(lancamento)
        .set({ valorCentavos: 1 })
        .where(eq(lancamento.id, fx.lancamentoId["A-1"]))
        .returning({ id: lancamento.id }),
    );
    expect(alterados).toEqual([]);
  });
});

describe("RLS: apropriação, itens do orçamento e baixas sem pagamento (ligados a obra)", () => {
  const OBRAS = ["A-1", "A-2", "B-1"] as const;
  const empresaDa = (codigo: (typeof OBRAS)[number]) => (codigo === "B-1" ? fx.ids.empresaB : fx.ids.empresaA);

  beforeAll(async () => {
    await getDb().insert(lancamentoApropriacao).values(
      OBRAS.map((c) => ({ empresaId: empresaDa(c), obraId: fx.obraId[c], lancamentoId: fx.lancamentoId[c], itemCodigo: `item ${c}`, percentualBps: 10_000, valorCentavos: 100_000 })),
    );
    await getDb().insert(orcamentoItem).values(OBRAS.map((c) => ({ empresaId: empresaDa(c), obraId: fx.obraId[c], codigo: "01.001", descricao: `item ${c}`, valorOrcadoCentavos: 500_000 })));
    const integracoes = await getDb()
      .insert(integracao)
      .values([fx.ids.empresaA, fx.ids.empresaB].map((empresaId) => ({ empresaId, erp: "sienge" as const, nome: `ERP ${empresaId}`, endereco: fx.tag })))
      .returning({ id: integracao.id, empresaId: integracao.empresaId });
    await getDb().insert(baixaSemPagamento).values(
      OBRAS.map((c) => ({
        empresaId: empresaDa(c),
        obraId: fx.obraId[c],
        integracaoId: integracoes.find((i) => i.empresaId === empresaDa(c))!.id,
        tipo: "custo" as const,
        titulo: "1",
        parcela: c,
        tipoBaixa: `item ${c}`,
        valorCentavos: 100,
        idOrigem: `out:1/${c}:p1`,
      })),
    );
  });
  afterAll(async () => {
    await getDb().delete(integracao).where(inArray(integracao.empresaId, [fx.ids.empresaA, fx.ids.empresaB])); // as baixas caem junto
  });

  const visiveis = (ctx: AppContext) =>
    withScope(ctx, async (tx) => {
      // Sem filtro por empresa de propósito (só o da fixture): quem isola aqui é o banco.
      const a = await tx.select({ n: lancamentoApropriacao.itemCodigo }).from(lancamentoApropriacao).where(inArray(lancamentoApropriacao.obraId, fx.todasObras));
      const i = await tx.select({ n: orcamentoItem.descricao }).from(orcamentoItem).where(inArray(orcamentoItem.obraId, fx.todasObras));
      const b = await tx.select({ n: baixaSemPagamento.tipoBaixa }).from(baixaSemPagamento).where(inArray(baixaSemPagamento.obraId, fx.todasObras));
      return { apropriacoes: a.map((r) => r.n).sort(), itens: i.map((r) => r.n).sort(), baixas: b.map((r) => r.n).sort() };
    });

  it.each([
    ["admin", ["item A-1", "item A-2", "item B-1"]],
    ["empresaA", ["item A-1", "item A-2"]],
    ["clienteA", ["item A-1"]],
    ["empresaB", ["item B-1"]],
    ["semVinculo", []],
  ] as const)("%s vê só o que lhe cabe", async (quem, esperado) => {
    expect(await visiveis(fx.ctx[quem])).toEqual({ apropriacoes: esperado, itens: esperado, baixas: esperado });
  });

  it("empresa e cliente não escrevem", async () => {
    for (const quem of ["empresaA", "clienteA"] as const) {
      await falhaCom(
        withScope(fx.ctx[quem], (tx) =>
          tx.insert(lancamentoApropriacao).values({ empresaId: fx.ids.empresaA, obraId: fx.obraId["A-1"], lancamentoId: fx.lancamentoId["A-1"], itemCodigo: "x", valorCentavos: 1 }),
        ),
        /row-level security/,
      );
      await falhaCom(
        withScope(fx.ctx[quem], (tx) => tx.insert(orcamentoItem).values({ empresaId: fx.ids.empresaA, obraId: fx.obraId["A-1"], codigo: "99", valorOrcadoCentavos: 1 })),
        /row-level security/,
      );
      // Sem linha nenhuma afetada: a política de escrita é só do administrador.
      const apagadas = await withScope(fx.ctx[quem], (tx) => tx.delete(baixaSemPagamento).where(eq(baixaSemPagamento.obraId, fx.obraId["A-1"])).returning({ id: baixaSemPagamento.id }));
      expect(apagadas).toEqual([]);
    }
  });

  it("a apropriação é sempre da mesma obra do lançamento, e sai junto com ele", async () => {
    await falhaCom(
      getDb().insert(lancamentoApropriacao).values({ empresaId: fx.ids.empresaA, obraId: fx.obraId["A-2"], lancamentoId: fx.lancamentoId["A-1"], itemCodigo: "x", valorCentavos: 1 }),
      /apropriacao_lancamento_fk/,
    );
    const [novo] = await getDb()
      .insert(lancamento)
      .values({ empresaId: fx.ids.empresaA, obraId: fx.obraId["A-1"], categoriaId: fx.categoriaId.A, tipo: "custo", valorCentavos: 10, dataCompetencia: "2026-03-01" })
      .returning({ id: lancamento.id });
    await getDb().insert(lancamentoApropriacao).values({ empresaId: fx.ids.empresaA, obraId: fx.obraId["A-1"], lancamentoId: novo!.id, itemCodigo: "x", valorCentavos: 10 });
    await getDb().delete(lancamento).where(eq(lancamento.id, novo!.id));
    expect(await getDb().select().from(lancamentoApropriacao).where(eq(lancamentoApropriacao.lancamentoId, novo!.id))).toEqual([]);
  });
});

describe("RLS: pedidos, contratos, medições e solicitações (ligados a obra)", () => {
  const OBRAS = ["A-1", "A-2", "B-1"] as const;
  const empresaDa = (codigo: (typeof OBRAS)[number]) => (codigo === "B-1" ? fx.ids.empresaB : fx.ids.empresaA);
  const integracaoDa: Record<string, string> = {};
  const compromissoDa: Record<string, string> = {};
  const novo = (c: (typeof OBRAS)[number], extra: Partial<typeof compromisso.$inferInsert> = {}) => ({
    empresaId: empresaDa(c), obraId: fx.obraId[c], integracaoId: integracaoDa[empresaDa(c)]!, obraOrigem: c, tipo: "contrato" as const, idOrigem: `con:${c}`, numero: `item ${c}`, situacao: "autorizado" as const, valorCentavos: 100, saldoCentavos: 100, ...extra,
  });

  beforeAll(async () => {
    const criadas = await getDb()
      .insert(integracao)
      .values([fx.ids.empresaA, fx.ids.empresaB].map((empresaId) => ({ empresaId, erp: "sienge" as const, nome: `ERP ${empresaId}`, endereco: fx.tag })))
      .returning({ id: integracao.id, empresaId: integracao.empresaId });
    for (const i of criadas) integracaoDa[i.empresaId] = i.id;
    for (const c of OBRAS) {
      const [k] = await getDb().insert(compromisso).values(novo(c)).returning({ id: compromisso.id });
      compromissoDa[c] = k!.id;
      const base = { empresaId: empresaDa(c), obraId: fx.obraId[c] };
      await getDb().insert(compromissoApropriacao).values({ ...base, compromissoId: k!.id, itemCodigo: `item ${c}`, saldoCentavos: 100 });
      await getDb().insert(medicao).values({ ...base, compromissoId: k!.id, numero: 1, valorCentavos: 10, situacao: "autorizado", titulos: [`item ${c}`] });
      await getDb().insert(solicitacaoCompra).values({ ...base, integracaoId: integracaoDa[empresaDa(c)]!, obraOrigem: c, idOrigem: `sol:${c}`, numero: "1", item: 1, descricao: `item ${c}`, situacao: "autorizado" });
    }
  });
  afterAll(async () => {
    await getDb().delete(integracao).where(inArray(integracao.empresaId, [fx.ids.empresaA, fx.ids.empresaB])); // tudo cai junto
  });

  const visiveis = (ctx: AppContext) =>
    withScope(ctx, async (tx) => {
      // Sem filtro por empresa de propósito (só o da fixture): quem isola aqui é o banco.
      const c = await tx.select({ n: compromisso.numero }).from(compromisso).where(inArray(compromisso.obraId, fx.todasObras));
      const a = await tx.select({ n: compromissoApropriacao.itemCodigo }).from(compromissoApropriacao).where(inArray(compromissoApropriacao.obraId, fx.todasObras));
      const m = await tx.select({ n: medicao.titulos }).from(medicao).where(inArray(medicao.obraId, fx.todasObras));
      const s = await tx.select({ n: solicitacaoCompra.descricao }).from(solicitacaoCompra).where(inArray(solicitacaoCompra.obraId, fx.todasObras));
      return { compromissos: c.map((r) => r.n).sort(), fatias: a.map((r) => r.n).sort(), medicoes: m.flatMap((r) => r.n ?? []).sort(), solicitacoes: s.map((r) => r.n).sort() };
    });

  it.each([
    ["admin", ["item A-1", "item A-2", "item B-1"]],
    ["empresaA", ["item A-1", "item A-2"]],
    ["clienteA", ["item A-1"]],
    ["empresaB", ["item B-1"]],
    ["semVinculo", []],
  ] as const)("%s vê só o que lhe cabe", async (quem, esperado) => {
    expect(await visiveis(fx.ctx[quem])).toEqual({ compromissos: esperado, fatias: esperado, medicoes: esperado, solicitacoes: esperado });
  });

  it("empresa e cliente não escrevem em nenhuma delas", async () => {
    for (const quem of ["empresaA", "clienteA"] as const) {
      const base = { empresaId: fx.ids.empresaA, obraId: fx.obraId["A-1"] };
      await falhaCom(withScope(fx.ctx[quem], (tx) => tx.insert(compromisso).values(novo("A-1", { idOrigem: "x" }))), /row-level security/);
      await falhaCom(withScope(fx.ctx[quem], (tx) => tx.insert(compromissoApropriacao).values({ ...base, compromissoId: compromissoDa["A-1"]!, itemCodigo: "x", saldoCentavos: 1 })), /row-level security/);
      await falhaCom(withScope(fx.ctx[quem], (tx) => tx.insert(medicao).values({ ...base, compromissoId: compromissoDa["A-1"]!, numero: 9, valorCentavos: 1, situacao: "autorizado" })), /row-level security/);
      expect(await withScope(fx.ctx[quem], (tx) => tx.delete(solicitacaoCompra).where(eq(solicitacaoCompra.obraId, fx.obraId["A-1"])).returning({ id: solicitacaoCompra.id }))).toEqual([]);
      expect(await withScope(fx.ctx[quem], (tx) => tx.update(compromisso).set({ contaCentavos: 1 }).where(eq(compromisso.id, compromissoDa["A-1"]!)).returning({ id: compromisso.id }))).toEqual([]);
    }
  });

  it("compromisso é da obra, da empresa e da integração da mesma empresa; fatia e medição, da obra do compromisso", async () => {
    await falhaCom(getDb().insert(compromisso).values(novo("A-1", { idOrigem: "x", obraId: fx.obraId["B-1"] })), /compromisso_obra_empresa_fk/);
    await falhaCom(getDb().insert(compromisso).values(novo("A-1", { idOrigem: "x", integracaoId: integracaoDa[fx.ids.empresaB]! })), /compromisso_integracao_fk/);
    const outraObra = { empresaId: fx.ids.empresaA, obraId: fx.obraId["A-2"], compromissoId: compromissoDa["A-1"]! };
    await falhaCom(getDb().insert(compromissoApropriacao).values({ ...outraObra, itemCodigo: "x", saldoCentavos: 1 }), /compromisso_apropriacao_fk/);
    await falhaCom(getDb().insert(medicao).values({ ...outraObra, numero: 9, valorCentavos: 1, situacao: "autorizado" }), /medicao_compromisso_fk/);
    await falhaCom(
      getDb().insert(solicitacaoCompra).values({ empresaId: fx.ids.empresaA, obraId: fx.obraId["B-1"], integracaoId: integracaoDa[fx.ids.empresaA]!, obraOrigem: "x", idOrigem: "x", numero: "1", item: 1, descricao: "x", situacao: "autorizado" }),
      /solicitacao_obra_empresa_fk/,
    );
  });
});

describe("RLS: categorias (por empresa)", () => {
  const nomesVisiveis = async (ctx: AppContext) =>
    (
      await withScope(ctx, (tx) =>
        tx
          .select({ empresaId: categoria.empresaId })
          .from(categoria)
          .where(inArray(categoria.id, Object.values(fx.categoriaId))),
      )
    ).map((r) => r.empresaId);

  it("empresa e cliente leem as categorias da própria empresa, e só elas", async () => {
    expect(await nomesVisiveis(fx.ctx.empresaA)).toEqual([fx.ids.empresaA]);
    expect(await nomesVisiveis(fx.ctx.clienteA)).toEqual([fx.ids.empresaA]);
    expect(await nomesVisiveis(fx.ctx.empresaB)).toEqual([fx.ids.empresaB]);
    expect(await nomesVisiveis(fx.ctx.semVinculo)).toEqual([]);
  });
});

describe("RLS: integração", () => {
  it("empresa e cliente leem a integração da própria empresa; outra empresa não; só o admin grava", async () => {
    const [criada] = await withScope(fx.ctx.admin, (tx) =>
      tx
        .insert(integracao)
        .values({
          empresaId: fx.ids.empresaA,
          erp: "sienge",
          nome: `Sienge ${fx.tag}`,
          endereco: "exemplo",
          credenciaisEnc: "v1.segredo.criptografado",
        })
        .returning({ id: integracao.id }),
    );
    expect(criada).toBeDefined();

    for (const quem of ["empresaA", "clienteA"] as const) {
      const rows = await withScope(fx.ctx[quem], (tx) =>
        tx.select({ id: integracao.id }).from(integracao).where(eq(integracao.id, criada!.id)),
      );
      expect(rows, quem).toEqual([{ id: criada!.id }]);
    }
    for (const quem of ["empresaB", "semVinculo"] as const) {
      const rows = await withScope(fx.ctx[quem], (tx) =>
        tx.select({ id: integracao.id }).from(integracao).where(eq(integracao.id, criada!.id)),
      );
      expect(rows, quem).toEqual([]);
    }
    const doAdmin = await withScope(fx.ctx.admin, (tx) =>
      tx.select({ id: integracao.id }).from(integracao).where(eq(integracao.id, criada!.id)),
    );
    expect(doAdmin).toHaveLength(1);

    await withScope(fx.ctx.empresaA, (tx) => tx.update(integracao).set({ nome: "não pode" }).where(eq(integracao.id, criada!.id)));
    const [depois] = await getDb().select({ nome: integracao.nome }).from(integracao).where(eq(integracao.id, criada!.id));
    expect(depois!.nome).toBe(`Sienge ${fx.tag}`);

    await getDb().delete(integracao).where(eq(integracao.id, criada!.id));
  });
});

describe("Auditoria é append-only", () => {
  it("administrador insere e lê; ninguém altera ou apaga pelo papel do app", async () => {
    await withScope(fx.ctx.admin, (tx) =>
      tx.insert(auditoria).values({
        empresaId: fx.ids.empresaA,
        usuarioId: fx.ids.admin,
        acao: "criar",
        entidade: "obra",
        resumo: `teste ${fx.tag}`,
      }),
    );

    const lidas = await withScope(fx.ctx.admin, (tx) =>
      tx.select().from(auditoria).where(eq(auditoria.empresaId, fx.ids.empresaA)),
    );
    expect(lidas.length).toBeGreaterThanOrEqual(1);

    await falhaCom(
      withScope(fx.ctx.admin, (tx) => tx.update(auditoria).set({ resumo: "adulterado" }).where(eq(auditoria.empresaId, fx.ids.empresaA))),
      /permission denied/,
    );
    await falhaCom(
      withScope(fx.ctx.admin, (tx) => tx.delete(auditoria).where(eq(auditoria.empresaId, fx.ids.empresaA))),
      /permission denied/,
    );
  });

  it("empresa e cliente não leem nem escrevem auditoria", async () => {
    for (const quem of ["empresaA", "clienteA"] as const) {
      const rows = await withScope(fx.ctx[quem], (tx) => tx.select().from(auditoria));
      expect(rows, quem).toEqual([]);
      await falhaCom(
        withScope(fx.ctx[quem], (tx) => tx.insert(auditoria).values({ acao: "criar", entidade: "x" })),
        /row-level security/,
      );
    }
  });
});

describe("Integridade entre empresas (FKs compostas)", () => {
  const base = () => ({
    empresaId: fx.ids.empresaA,
    obraId: fx.obraId["A-1"],
    categoriaId: fx.categoriaId.A,
    tipo: "custo" as const,
    valorCentavos: 500,
    dataCompetencia: "2026-03-01",
  });

  it("lançamento não pode usar categoria de outra empresa", async () => {
    await falhaCom(
      getDb().insert(lancamento).values({ ...base(), categoriaId: fx.categoriaId.B }),
      /lancamento_categoria_fk/,
    );
  });

  it("lançamento não pode apontar obra de outra empresa", async () => {
    await falhaCom(
      getDb().insert(lancamento).values({ ...base(), obraId: fx.obraId["B-1"] }),
      /lancamento_obra_empresa_fk/,
    );
  });

  it("etapa, lançamento e orçamento respeitam a obra da etapa", async () => {
    const [etapaA2] = await getDb()
      .insert(etapa)
      .values({ empresaId: fx.ids.empresaA, obraId: fx.obraId["A-2"], codigo: "01", nome: "Fundação" })
      .returning({ id: etapa.id });

    // Etapa da obra A-2 usada num lançamento da obra A-1: inválido.
    await falhaCom(
      getDb().insert(lancamento).values({ ...base(), etapaId: etapaA2!.id }),
      /lancamento_etapa_fk/,
    );
    await falhaCom(
      getDb().insert(orcamento).values({
        empresaId: fx.ids.empresaA,
        obraId: fx.obraId["A-1"],
        etapaId: etapaA2!.id,
        valorPrevistoCentavos: 1000,
      }),
      /orcamento_etapa_fk/,
    );
    // Etapa-pai de outra obra: inválido.
    await falhaCom(
      getDb().insert(etapa).values({
        empresaId: fx.ids.empresaA,
        obraId: fx.obraId["A-1"],
        paiId: etapaA2!.id,
        codigo: "01.1",
        nome: "Filha",
      }),
      /etapa_pai_fk/,
    );
  });
});

describe("Constraints de valor e data", () => {
  it("lançamento não aceita valor zero", async () => {
    await falhaCom(
      getDb().insert(lancamento).values({
        empresaId: fx.ids.empresaA,
        obraId: fx.obraId["A-1"],
        categoriaId: fx.categoriaId.A,
        tipo: "custo",
        valorCentavos: 0,
        dataCompetencia: "2026-03-01",
      }),
      /lancamento_valor_nao_zero/,
    );
  });

  it("orçamento não aceita valor negativo", async () => {
    await falhaCom(
      getDb().insert(orcamento).values({
        empresaId: fx.ids.empresaA,
        obraId: fx.obraId["A-1"],
        valorPrevistoCentavos: -1,
      }),
      /orcamento_valor_nao_negativo/,
    );
  });

  it("avanço físico: percentual 0–100% e competência no dia 1", async () => {
    const base = {
      empresaId: fx.ids.empresaA,
      obraId: fx.obraId["A-1"],
      tipo: "planejado" as const,
    };
    await falhaCom(
      getDb().insert(avancoFisico).values({ ...base, competencia: "2026-03-01", pctMesBps: 10_001 }),
      /avanco_pct_mes_faixa/,
    );
    await falhaCom(
      getDb().insert(avancoFisico).values({ ...base, competencia: "2026-03-15", pctMesBps: 100 }),
      /avanco_competencia_dia_1/,
    );
  });

  it("guarda centavos grandes sem perder precisão (bigint)", async () => {
    const grande = 9_007_199_254_740_000; // perto de 2^53, ainda inteiro seguro
    const [l] = await getDb()
      .insert(lancamento)
      .values({
        empresaId: fx.ids.empresaA,
        obraId: fx.obraId["A-1"],
        categoriaId: fx.categoriaId.A,
        tipo: "receita",
        valorCentavos: grande,
        dataCompetencia: "2026-03-01",
      })
      .returning({ valor: lancamento.valorCentavos, id: lancamento.id });
    expect(l?.valor).toBe(grande);
  });
});

describe("Idempotência por id_origem", () => {
  const dados = (idOrigem: string | null, valor = 1000) => ({
    empresaId: fx.ids.empresaA,
    obraId: fx.obraId["A-1"],
    categoriaId: fx.categoriaId.A,
    tipo: "custo" as const,
    valorCentavos: valor,
    dataCompetencia: "2026-04-01",
    origem: "planilha" as const,
    idOrigem,
  });

  it("não permite duas linhas com o mesmo id_origem na mesma origem", async () => {
    await getDb().insert(lancamento).values(dados(`dup-${fx.tag}`));
    await falhaCom(getDb().insert(lancamento).values(dados(`dup-${fx.tag}`)), /lancamento_origem_uidx|unique/);
  });

  it("linhas sem id_origem (lançamento manual) podem se repetir", async () => {
    await getDb().insert(lancamento).values(dados(null));
    await getDb().insert(lancamento).values(dados(null));
  });

  it("upsert atualiza a linha existente em vez de duplicar", async () => {
    const chave = `up-${fx.tag}`;
    const upsert = (valor: number) =>
      getDb().execute(sql`
        insert into lancamento
          (empresa_id, obra_id, categoria_id, tipo, valor_centavos, data_competencia, origem, id_origem)
        values
          (${fx.ids.empresaA}, ${fx.obraId["A-1"]}, ${fx.categoriaId.A}, 'custo', ${valor}, '2026-04-01', 'planilha', ${chave})
        on conflict (empresa_id, origem, (coalesce(integracao_id, '00000000-0000-0000-0000-000000000000'::uuid)), id_origem)
          where id_origem is not null
        do update set valor_centavos = excluded.valor_centavos, updated_at = now()`);

    await upsert(1000);
    await upsert(2500);

    const rows = await getDb()
      .select({ valor: lancamento.valorCentavos })
      .from(lancamento)
      .where(eq(lancamento.idOrigem, chave));
    expect(rows).toEqual([{ valor: 2500 }]);
  });
});
