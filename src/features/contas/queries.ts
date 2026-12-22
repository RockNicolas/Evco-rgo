import { type SQL, and, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { AppContext } from "@/features/auth/context";
import { type Vencimentos, agruparPorFaixa } from "@/features/dashboards/faixas";
import { type Mes, adicionarMeses, diasEntre, mesDe, mesesEntre } from "@/features/dashboards/periodo";
import { type Recorte, comBase, daCarteira, doRecorte } from "@/features/resultado/base";
import { type EtapaOpcao, type ObraEscolhida, type Unidade, etapasDaObra, obrasVisiveis, soDaObra, unidadesDaObra } from "@/features/resultado/queries";
import type { LancamentoClasse } from "@/lib/domain";
import { baixaSemPagamento } from "@/server/db/schema";
import { type Tx, withScope } from "@/server/db/scope";
import { type ColunaComNomes, type ColunaComOrdem, type Intervalo, MAX_NOMES_NA_LISTA, type NomeDaColuna, ORDEM_PADRAO, type Ordem, SEM_FORNECEDOR, type TelaDeContas } from "./colunas";
import { type FiltrosAPagar, type FiltrosPagas, intervaloDasPagas, intervaloDoPrazo, mesesDoGrafico } from "./filtros";

/**
 * Contas a pagar e contas pagas. Uma linha da tela é um DOCUMENTO: a parcela do ERP pode estar gravada em
 * várias linhas (uma por centro de custo e categoria) e em várias fatias (uma por item do orçamento), e
 * aqui elas voltam a ser uma conta só. Com filtro de unidade, etapa ou "referente a", o valor é só a parte dele.
 *
 * Entra tudo o que é saída de dinheiro, inclusive o que fica fora do custo da obra (devolução a sócios),
 * que aparece somado à parte para a conta fechar com o painel.
 */
export const TAMANHO_PAGINA = 25;
/** Quantas contas cabem em cada arquivo: o PDF fica lento e pesado muito antes do Excel. */
export const LIMITES_CONTAS = { xlsx: 20_000, pdf: 500 } as const;

export type Conta = {
  chave: string;
  obraId: string;
  obraCodigo: string;
  obraNome: string;
  /** Vencimento (a pagar) ou data do pagamento (pagas). */
  data: string | null;
  contraparte: string | null;
  documento: string | null;
  titulo: string | null;
  parcela: string | null;
  /** A que o valor se refere: o maior item do orçamento ou, sem apropriação, a categoria. */
  referente: string;
  /** Quantos outros itens a mesma conta tem. */
  outros: number;
  etapa: string | null;
  outrasEtapas: number;
  isPrevisao: boolean;
  classe: LancamentoClasse;
  valor: number;
};

type ContaBruta = {
  chave: string; obra_id: string; obra_codigo: string; obra_nome: string; data: string | null; contraparte: string | null; documento: string | null;
  titulo: string | null; parcela: string | null; referente: string; outros: number; etapa: string | null; outras_etapas: number;
  is_previsao: boolean; classe: LancamentoClasse; valor: string;
};

const n = (v: unknown): number => Number(v ?? 0);
const linhasDe = async <T>(tx: Tx, consulta: SQL) => (await tx.execute(consulta)).rows as T[];
/** Escapa os curingas do LIKE: a busca é por texto literal. */
const contem = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

const recorteDe = (f: { empresa?: string; obra?: string; unidade?: string; etapa?: string }): Recorte => ({ empresaId: f.empresa, obraId: f.obra, unidade: f.unidade, etapa: f.etapa });

const busca = (q: string | undefined): SQL =>
  q === undefined ? sql`true` : sql`(contraparte ilike ${contem(q)} or documento ilike ${contem(q)} or titulo ilike ${contem(q)} or referente ilike ${contem(q)})`;

/** Contas em aberto que a tela considera; o prazo só recorta a lista (gráfico e totais mostram todos). */
const emAberto = (f: FiltrosAPagar): SQL =>
  and(sql`situacao = 'a_realizar'`, doRecorte(recorteDe(f)), busca(f.q), f.tipo ? sql`is_previsao = ${f.tipo === "previsao"}` : undefined)!;

const pagas = (f: FiltrosPagas): SQL => and(sql`situacao = 'realizado' and movimenta_caixa`, doRecorte(recorteDe(f)), busca(f.q))!;

const entre = (coluna: SQL, i: Intervalo): SQL =>
  and(i.de ? sql`${coluna} >= ${i.de}::date` : undefined, i.ate ? sql`${coluna} <= ${i.ate}::date` : undefined) ?? sql`true`;

/** Junta as fatias de volta em documentos. `data` separa pagamentos do mesmo título em dias diferentes. */
const documentos = (data: SQL, onde: SQL): SQL => sql`(
  select documento_chave as chave, obra_id, ${data} as data, is_previsao,
    max(contraparte) as contraparte, max(documento) as documento, max(titulo) as titulo, max(parcela) as parcela,
    (array_agg(referente order by abs(valor) desc, referente))[1] as referente, count(distinct referente)::int - 1 as outros,
    (array_agg(etapa_nome order by abs(valor) desc, etapa_nome) filter (where etapa_nome is not null))[1] as etapa,
    greatest(count(distinct etapa_nome)::int - 1, 0) as outras_etapas,
    max(classe::text) filter (where classe <> 'operacional') as fora, sum(valor)::bigint as valor
  from fatia where ${onde} group by documento_chave, obra_id, ${data}, is_previsao
) d`;

type NomesEscolhidos = { [C in ColunaComNomes]?: string[] };
const FORNECEDOR = sql`coalesce(contraparte, ${SEM_FORNECEDOR})`;

/** Os nomes escolhidos no alto das colunas. Uma conta com vários itens fica só com a parte dos escolhidos. */
const dosNomes = (f: NomesEscolhidos): SQL | undefined => and(f.fornecedor && inArray(FORNECEDOR, f.fornecedor), f.referente && inArray(sql`referente`, f.referente));

export type NomesDasColunas = Record<ColunaComNomes, NomeDaColuna[]>;

/**
 * Os nomes de cada coluna: primeiro os escolhidos, depois do que mais soma para o que menos soma. O que foi
 * escolhido numa coluna recorta a outra, nunca ela mesma.
 */
async function nomesDasColunas(tx: Tx, base: SQL, onde: SQL, f: NomesEscolhidos): Promise<NomesDasColunas> {
  const linhas = await linhasDe<{ fornecedor: string | null; referente: string | null; do_fornecedor: string | null; do_referente: string | null }>(
    tx,
    sql`${base} select fornecedor, referente,
        (sum(valor) filter (where ${f.referente ? inArray(sql`referente`, f.referente) : sql`true`}))::bigint as do_fornecedor,
        (sum(valor) filter (where ${f.fornecedor ? inArray(sql`fornecedor`, f.fornecedor) : sql`true`}))::bigint as do_referente
      from (select ${FORNECEDOR} as fornecedor, referente, valor from fatia where ${onde}) x
      group by grouping sets ((fornecedor), (referente))`,
  );
  const daColuna = (coluna: ColunaComNomes, valor: "do_fornecedor" | "do_referente"): NomeDaColuna[] => {
    // Escolhido que não soma mais nada (mudou o mês, por exemplo) continua na lista, para poder ser desmarcado.
    const valores = new Map((f[coluna] ?? []).map((nome) => [nome, 0]));
    const escolhidos = new Set(valores.keys());
    for (const l of linhas) if (l[coluna] !== null && l[valor] !== null) valores.set(l[coluna], n(l[valor]));
    return [...valores]
      .map(([nome, valor]) => ({ nome, valor }))
      .sort((a, b) => Number(escolhidos.has(b.nome)) - Number(escolhidos.has(a.nome)) || b.valor - a.valor || a.nome.localeCompare(b.nome, "pt-BR"))
      .slice(0, MAX_NOMES_NA_LISTA);
  };
  return { fornecedor: daColuna("fornecedor", "do_fornecedor"), referente: daColuna("referente", "do_referente") };
}

const COLUNA: Record<ColunaComOrdem, SQL> = {
  data: sql`d.data`,
  fornecedor: sql`d.contraparte collate "pt-BR-x-icu"`,
  referente: sql`d.referente collate "pt-BR-x-icu"`,
  valor: sql`d.valor`,
};

/** A ordem pedida; empate segue a data, como a tela abre, e o maior valor. Os últimos só garantem que nenhuma conta repita ou suma entre as páginas. */
function ordenar(tela: TelaDeContas, ordem: Ordem = ORDEM_PADRAO[tela]): SQL {
  const por = (o: Ordem) => sql`${COLUNA[o.replace("-", "") as ColunaComOrdem]} ${sql.raw(o.startsWith("-") ? "desc" : "asc")} nulls last`;
  return sql`${por(ordem)}, ${por(ORDEM_PADRAO[tela])}, d.valor desc, d.chave, d.obra_id, d.is_previsao`;
}

async function listar(tx: Tx, base: SQL, docs: SQL, ordem: SQL, pagina: number, tamanho: number) {
  const [t] = await linhasDe<{ total: number; soma: string }>(tx, sql`${base} select count(*)::int as total, coalesce(sum(valor), 0)::bigint as soma from ${docs}`);
  const total = t?.total ?? 0;
  const totalPaginas = Math.max(1, Math.ceil(total / tamanho));
  const atual = Math.min(pagina, totalPaginas);
  const linhas =
    total === 0
      ? []
      : await linhasDe<ContaBruta>(
          tx,
          sql`${base} select d.chave, d.obra_id, o.codigo as obra_codigo, o.nome as obra_nome, to_char(d.data, 'YYYY-MM-DD') as data, d.contraparte, d.documento, d.titulo, d.parcela,
              d.referente, d.outros, d.etapa, d.outras_etapas, d.is_previsao, coalesce(d.fora, 'operacional') as classe, d.valor
            from ${docs} join obra o on o.id = d.obra_id order by ${ordem} limit ${tamanho} offset ${(atual - 1) * tamanho}`,
        );
  return {
    contas: linhas.map((l): Conta => ({
      chave: l.chave,
      obraId: l.obra_id,
      obraCodigo: l.obra_codigo,
      obraNome: l.obra_nome,
      data: l.data,
      contraparte: l.contraparte,
      documento: l.documento,
      titulo: l.titulo,
      parcela: l.parcela,
      referente: l.referente,
      outros: l.outros,
      etapa: l.etapa,
      outrasEtapas: l.outras_etapas,
      isPrevisao: l.is_previsao,
      classe: l.classe,
      valor: n(l.valor),
    })),
    total,
    soma: n(t?.soma),
    pagina: atual,
    totalPaginas,
  };
}

export type ListaContas = Awaited<ReturnType<typeof listar>>;

/** Obras, unidades e etapas que o usuário pode escolher nos filtros. */
export type OpcoesContas = {
  empresas: { id: string; nome: string }[];
  obras: ObraEscolhida[];
  unidades: Unidade[];
  etapas: EtapaOpcao[];
};

async function opcoes(tx: Tx, ctx: AppContext, obraId: string | undefined): Promise<OpcoesContas> {
  const obras = await obrasVisiveis(tx, ctx);
  const empresas = [...new Map(obras.map((o) => [o.empresaId, { id: o.empresaId, nome: o.empresaNome }])).values()];
  if (!obraId || !obras.some((o) => o.id === obraId)) return { empresas, obras, unidades: [], etapas: [] };
  return { empresas, obras, unidades: await unidadesDaObra(tx, ctx, obraId), etapas: await etapasDaObra(tx, obraId) };
}

export type ContasAPagar = {
  filtros: FiltrosAPagar;
  hoje: string;
  opcoes: OpcoesContas;
  prazos: Vencimentos;
  totais: { vencidas: number; comNota: number; previsao: number; total: number; foraDoCusto: number };
  lista: ListaContas;
  nomes: NomesDasColunas;
};

/** O que a lista pode mostrar, antes dos nomes escolhidos no alto das colunas. */
const noPrazo = (f: FiltrosAPagar, hoje: string): SQL => and(emAberto(f), entre(sql`vencimento`, intervaloDoPrazo(f.prazo, hoje)))!;
const noPeriodo = (f: FiltrosPagas): SQL => and(pagas(f), entre(sql`pago_em`, intervaloDasPagas(f)))!;

const listaAPagar = (f: FiltrosAPagar, hoje: string) => documentos(sql`vencimento`, and(noPrazo(f, hoje), dosNomes(f))!);
const listaPagas = (f: FiltrosPagas) => documentos(sql`pago_em`, and(noPeriodo(f), dosNomes(f))!);

export async function carregarContasAPagar(ctx: AppContext, pedido: FiltrosAPagar, hoje: string): Promise<ContasAPagar> {
  return withScope(ctx, async (tx) => {
    const op = await opcoes(tx, ctx, pedido.obra);
    const f = soDaObra(pedido, op);
    const base = comBase(ctx, recorteDe(f));
    const porData = await linhasDe<{ is_previsao: boolean; vencimento: string | null; valor: string; fora: string }>(
      tx,
      sql`${base} select is_previsao, to_char(vencimento, 'YYYY-MM-DD') as vencimento, sum(valor)::bigint as valor,
        coalesce(sum(valor) filter (where classe <> 'operacional'), 0)::bigint as fora
        from fatia where ${emAberto(f)} group by is_previsao, vencimento`,
    );
    const prazos = agruparPorFaixa(porData.map((l) => ({ dias: l.vencimento ? diasEntre(hoje, l.vencimento) : null, isPrevisao: l.is_previsao, valor: n(l.valor) })));
    const soma = (filtro: (l: (typeof porData)[number]) => boolean, campo: "valor" | "fora" = "valor") => porData.filter(filtro).reduce((s, l) => s + n(l[campo]), 0);
    const vencidas = prazos.faixas.find((x) => x.faixa === "vencidas")!;
    return {
      filtros: f,
      hoje,
      opcoes: op,
      prazos,
      totais: {
        vencidas: vencidas.efetivo + vencidas.previsao,
        comNota: soma((l) => !l.is_previsao),
        previsao: soma((l) => l.is_previsao),
        total: soma(() => true),
        foraDoCusto: soma(() => true, "fora"),
      },
      lista: await listar(tx, base, listaAPagar(f, hoje), ordenar("a_pagar", f.ordem), f.pagina, TAMANHO_PAGINA),
      nomes: await nomesDasColunas(tx, base, noPrazo(f, hoje), f),
    };
  });
}

export type BaixaDoPeriodo = { tipo: string; quantidade: number; valor: number };

export type ContasPagas = {
  filtros: FiltrosPagas;
  hoje: string;
  opcoes: OpcoesContas;
  /** Meses que podem ser escolhidos, do mais novo para o mais antigo. */
  mesesDisponiveis: Mes[];
  meses: { mes: Mes; valor: number }[];
  /** `doOrcado` = a parte do custo pago nas obras que têm orçamento: é ela que se compara com `orcado`. */
  totais: { pago: number; foraDoCusto: number; orcado: number; doOrcado: number; doMes: number; doMesAnterior: number };
  /** Baixas do mês ou do período que não são pagamento (da obra inteira: elas não são divididas por unidade nem etapa). */
  foraDaSoma: BaixaDoPeriodo[];
  lista: ListaContas;
  nomes: NomesDasColunas;
};

/** Do primeiro mês com pagamento ao atual, sempre com o escolhido; datas absurdas não esticam a lista. */
function mesesParaEscolher(comPagamento: Mes[], escolhido: Mes, hoje: string): Mes[] {
  const atual = mesDe(hoje);
  const limite = adicionarMeses(atual, -(MAX_MESES_NA_LISTA - 1));
  const todos = [...comPagamento, atual, escolhido].sort();
  const lista = mesesEntre(todos[0]! < limite ? limite : todos[0]!, todos[todos.length - 1]!).slice(-MAX_MESES_NA_LISTA);
  return [...new Set([...lista, escolhido])].sort().reverse();
}

const MAX_MESES_NA_LISTA = 60;

export async function carregarContasPagas(ctx: AppContext, pedido: FiltrosPagas, hoje: string): Promise<ContasPagas> {
  return withScope(ctx, async (tx) => {
    const op = await opcoes(tx, ctx, pedido.obra);
    const f = soDaObra(pedido, op);
    const base = comBase(ctx, recorteDe(f));
    const porMes = await linhasDe<{ mes: Mes; valor: string; fora: string; do_orcado: string }>(
      tx,
      sql`${base} select to_char(pago_em, 'YYYY-MM') as mes, sum(valor)::bigint as valor,
        coalesce(sum(valor) filter (where classe <> 'operacional'), 0)::bigint as fora,
        coalesce(sum(valor) filter (where classe = 'operacional' and obra_id in (
          select obra_id from orcada where ${doRecorte(recorteDe(f))} group by 1 having sum(valor) > 0)), 0)::bigint as do_orcado
        from fatia where ${pagas(f)} group by 1`,
    );
    const [o] = await linhasDe<{ total: string }>(tx, sql`${base} select coalesce(sum(valor), 0)::bigint as total from orcada where ${doRecorte(recorteDe(f))}`);
    const b = alias(baixaSemPagamento, "b");
    const fora = await linhasDe<{ tipo: string; quantidade: number; valor: string }>(
      tx,
      sql`select b.tipo_baixa as tipo, count(distinct (b.integracao_id, b.titulo, b.parcela, split_part(b.id_origem, ':', 3)))::int as quantidade, sum(b.valor_centavos)::bigint as valor
        from baixa_sem_pagamento b
        where b.tipo = 'custo' and ${daCarteira(ctx, recorteDe(f), b)} and ${entre(sql`b.data_baixa`, intervaloDasPagas(f))}
        group by b.tipo_baixa order by 3 desc`,
    );

    const valorDo = new Map(porMes.map((m) => [m.mes, n(m.valor)]));
    return {
      filtros: f,
      hoje,
      opcoes: op,
      mesesDisponiveis: mesesParaEscolher(porMes.map((m) => m.mes), f.mes, hoje),
      meses: mesesDoGrafico(f.mes, hoje).map((mes) => ({ mes, valor: valorDo.get(mes) ?? 0 })),
      totais: {
        pago: porMes.reduce((s, m) => s + n(m.valor), 0),
        foraDoCusto: porMes.reduce((s, m) => s + n(m.fora), 0),
        orcado: n(o?.total),
        doOrcado: porMes.reduce((s, m) => s + n(m.do_orcado), 0),
        doMes: valorDo.get(f.mes) ?? 0,
        doMesAnterior: valorDo.get(adicionarMeses(f.mes, -1)) ?? 0,
      },
      foraDaSoma: fora.map((x) => ({ tipo: x.tipo, quantidade: x.quantidade, valor: n(x.valor) })),
      lista: await listar(tx, base, listaPagas(f), ordenar("pagas", f.ordem), f.pagina, TAMANHO_PAGINA),
      nomes: await nomesDasColunas(tx, base, noPeriodo(f), f),
    };
  });
}

/** As contas da tela, sem paginar, para os relatórios. */
export async function contasParaExportar(
  ctx: AppContext,
  pedido: { tela: "a_pagar"; filtros: FiltrosAPagar; hoje: string } | { tela: "pagas"; filtros: FiltrosPagas },
  limite: number = LIMITES_CONTAS.xlsx,
): Promise<ListaContas & { excedeLimite: boolean; opcoes: OpcoesContas }> {
  return withScope(ctx, async (tx) => {
    const op = await opcoes(tx, ctx, pedido.filtros.obra);
    const base = comBase(ctx, recorteDe(pedido.filtros));
    const docs = pedido.tela === "a_pagar" ? listaAPagar(soDaObra(pedido.filtros, op), pedido.hoje) : listaPagas(soDaObra(pedido.filtros, op));
    const lista = await listar(tx, base, docs, ordenar(pedido.tela, pedido.filtros.ordem), 1, limite);
    return { ...lista, opcoes: op, excedeLimite: lista.total > limite };
  });
}
