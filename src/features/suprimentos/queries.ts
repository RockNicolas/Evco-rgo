import { type SQL, and, desc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { AppContext } from "@/features/auth/context";
import { comBase, daCarteira, doRecorte } from "@/features/resultado/base";
import {
  type EtapaOpcao,
  type ObraEscolhida,
  type RecorteObra,
  type Unidade,
  escolherObra,
  etapasDaObra,
  obrasVisiveis,
  soDaObra,
  unidadesDaObra,
} from "@/features/resultado/queries";
import type { CompraSituacao, CompromissoTipo, CustoNatureza } from "@/lib/domain";
import { compromisso, medicao, solicitacaoCompra } from "@/server/db/schema";
import { type Tx, withScope } from "@/server/db/scope";
import { type Compra, type ResumoDasCompras, resumirCompras } from "./calculos";
import type { FiltrosSuprimentos } from "./filtros";

/**
 * Tela Suprimentos: o que foi comprado e ainda não chegou, numa obra. Lê a mesma `compra` da base comum que soma no
 * comprometido (ver resultado/base.ts), então o que aqui "entra no comprometido" é o que as outras telas somam.
 */
export const TAMANHO_PAGINA = 20;
const MAX_FATIAS = 30;

export type Pagina<T> = { linhas: T[]; total: number; pagina: number; totalPaginas: number };

export type FatiaDaCompra = {
  linha: string;
  codigo: string | null;
  /** null = o ERP não informou o item do orçamento. */
  item: string | null;
  unidade: string | null;
  etapaId: string | null;
  etapa: string | null;
  natureza: CustoNatureza;
  falta: number;
  entra: number;
};

export type MedicaoDaCompra = {
  numero: number;
  data: string | null;
  vencimento: string | null;
  valor: number;
  aLiberar: number;
  situacao: CompraSituacao;
  /** Títulos que ela gerou. null = ainda não se sabe. */
  titulos: string[] | null;
};

export type CompraAberta = {
  id: string;
  tituloPrevisao: string | null;
  aditivos: number;
  aditivosCentavos: number;
  fatias: FatiaDaCompra[];
  totalFatias: number;
  medicoes: MedicaoDaCompra[];
};

export type Solicitacao = { id: string; numero: string; item: number; descricao: string; quantidade: number | null; unidadeMedida: string | null; estimado: number | null; situacao: CompraSituacao };

export type DadosDeSuprimentos = {
  obra: ObraEscolhida;
  /** Filtros que valeram de fato: unidade ou etapa de outra obra é ignorada. */
  filtros: FiltrosSuprimentos;
  unidades: Unidade[];
  etapas: EtapaOpcao[];
  resumo: ResumoDasCompras;
  pedidos: Pagina<Compra>;
  contratos: Pagina<Compra>;
  /** Da obra inteira: a solicitação não diz a unidade nem o item do orçamento. */
  solicitacoes: Pagina<Solicitacao> & { estimado: number; semEstimativa: number };
  aberta: CompraAberta | null;
};

export type TelaSuprimentos = { obras: ObraEscolhida[]; dados: DadosDeSuprimentos | null };

const n = (v: unknown): number => Number(v ?? 0);
const linhasDe = async <T>(tx: Tx, consulta: SQL) => (await tx.execute(consulta)).rows as T[];

type CompraBruta = {
  id: string; tipo: CompromissoTipo; numero: string; fornecedor: string | null; descricao: string | null; etapas: string[] | null; data: string | null; prazo: string | null;
  situacao: CompraSituacao; iniciado: boolean; atrasado: boolean; valor: string; saldo: string; saldo_conhecido: boolean; a_liberar: string;
  no_contrato: string; previsto: string; duvida: string; adiantado: string; falta: string | null; entra: string | null;
};

/** Pedidos e contratos com alguma coisa a entregar ou medir no recorte, do maior saldo para o menor. */
async function comprasDaObra(tx: Tx, ctx: AppContext, r: RecorteObra): Promise<Compra[]> {
  const k = alias(compromisso, "k");
  const inteira = r.unidade === undefined && r.etapa === undefined;
  const linhas = await linhasDe<CompraBruta>(
    tx,
    sql`${comBase(ctx, r)}
      select k.id, k.tipo, k.numero, coalesce(k.fornecedor, 'Fornecedor ' || k.fornecedor_origem) as fornecedor, k.descricao, p.etapas,
        to_char(k.data, 'YYYY-MM-DD') as data, to_char(k.prazo, 'YYYY-MM-DD') as prazo, k.situacao, k.iniciado, k.atrasado,
        k.valor_centavos as valor, k.saldo_centavos as saldo, k.saldo_conhecido, k.a_liberar_centavos as a_liberar,
        k.no_contrato_centavos as no_contrato, k.previsto_centavos as previsto, k.duvida_centavos as duvida, k.adiantado_centavos as adiantado, p.falta, p.entra
      from compromisso k
      left join (
        select compromisso_id, sum(saldo)::bigint as falta, sum(valor)::bigint as entra, array_agg(etapa_nome order by saldo desc, etapa_nome) filter (where etapa_nome is not null) as etapas
        from (select compromisso_id, etapa_nome, sum(saldo) as saldo, sum(valor) as valor from compra where ${doRecorte(r)} group by compromisso_id, etapa_nome) x
        group by compromisso_id
      ) p on p.compromisso_id = k.id
      where ${daCarteira(ctx, r, k)} and (p.falta > 0 ${inteira ? sql`or not k.saldo_conhecido` : sql``})
      order by coalesce(p.falta, 0) desc, k.numero, k.id`,
  );
  return linhas.map((c) => ({
    id: c.id,
    tipo: c.tipo,
    numero: c.numero,
    fornecedor: c.fornecedor,
    descricao: c.descricao,
    etapas: c.etapas ?? [],
    data: c.data,
    prazo: c.prazo,
    situacao: c.situacao,
    iniciado: c.iniciado,
    atrasado: c.atrasado,
    valor: n(c.valor),
    saldo: n(c.saldo),
    saldoConhecido: c.saldo_conhecido,
    aLiberar: n(c.a_liberar),
    noContrato: n(c.no_contrato),
    previsto: n(c.previsto),
    duvida: n(c.duvida),
    adiantado: n(c.adiantado),
    falta: n(c.falta),
    entra: n(c.entra),
  }));
}

/** Em que itens do orçamento a compra entra, e as medições do contrato. */
async function abrir(tx: Tx, ctx: AppContext, r: RecorteObra, id: string): Promise<CompraAberta> {
  const [dela] = await tx
    .select({ tituloPrevisao: compromisso.tituloPrevisao, aditivos: compromisso.aditivos, aditivosCentavos: compromisso.aditivosCentavos })
    .from(compromisso)
    .where(and(eq(compromisso.id, id), daCarteira(ctx, r, compromisso)));
  const fatias = await linhasDe<{ linha: string; codigo: string | null; nome: string; unidade: string | null; etapa_id: string | null; etapa: string | null; natureza: CustoNatureza; falta: string; entra: string; total: number }>(
    tx,
    sql`${comBase(ctx, r)} select linha, max(linha_codigo) as codigo, max(linha_nome) as nome, coalesce(max(unidade_nome), nullif(max(unidade_codigo), '')) as unidade, etapa_id, max(etapa_nome) as etapa, natureza,
        sum(saldo)::bigint as falta, sum(valor)::bigint as entra, (count(*) over ())::int as total
      from compra where compromisso_id = ${id}::uuid and ${doRecorte(r)}
      group by linha, etapa_id, natureza order by sum(saldo) desc, linha limit ${MAX_FATIAS}`,
  );
  const medicoes = await tx
    .select({ numero: medicao.numero, data: medicao.data, vencimento: medicao.vencimento, valor: medicao.valorCentavos, aLiberar: medicao.aLiberarCentavos, situacao: medicao.situacao, titulos: medicao.titulos })
    .from(medicao)
    .where(and(eq(medicao.compromissoId, id), daCarteira(ctx, r, medicao)))
    .orderBy(desc(medicao.numero));
  return {
    id,
    ...dela!,
    fatias: fatias.map((f) => ({ linha: f.linha, codigo: f.codigo, item: f.linha.startsWith("p:") ? null : f.nome, unidade: f.unidade, etapaId: f.etapa_id, etapa: f.etapa, natureza: f.natureza, falta: n(f.falta), entra: n(f.entra) })),
    totalFatias: fatias[0]?.total ?? 0,
    medicoes,
  };
}

async function solicitacoesDaObra(tx: Tx, ctx: AppContext, obraId: string, pedida: number): Promise<DadosDeSuprimentos["solicitacoes"]> {
  const daObra = daCarteira(ctx, { obraId }, solicitacaoCompra);
  const [t] = await linhasDe<{ total: number; estimado: string; sem: number }>(
    tx,
    sql`select count(*)::int as total, coalesce(sum(estimado_centavos), 0)::bigint as estimado, (count(*) filter (where estimado_centavos is null))::int as sem from ${solicitacaoCompra} where ${daObra}`,
  );
  const total = t?.total ?? 0;
  const totalPaginas = Math.max(1, Math.ceil(total / TAMANHO_PAGINA));
  const pagina = Math.min(pedida, totalPaginas);
  const linhas = await tx
    .select({
      id: solicitacaoCompra.id,
      numero: solicitacaoCompra.numero,
      item: solicitacaoCompra.item,
      descricao: solicitacaoCompra.descricao,
      quantidade: solicitacaoCompra.quantidade,
      unidadeMedida: solicitacaoCompra.unidadeMedida,
      estimado: solicitacaoCompra.estimadoCentavos,
      situacao: solicitacaoCompra.situacao,
    })
    .from(solicitacaoCompra)
    .where(daObra)
    // O número é texto: pelo tamanho antes, "1000" vem depois de "999".
    .orderBy(desc(sql`length(${solicitacaoCompra.numero})`), desc(solicitacaoCompra.numero), solicitacaoCompra.item)
    .limit(TAMANHO_PAGINA)
    .offset((pagina - 1) * TAMANHO_PAGINA);
  return { linhas, total, pagina, totalPaginas, estimado: n(t?.estimado), semEstimativa: t?.sem ?? 0 };
}

/** A página pedida ou, com uma compra aberta, a página em que ela está. */
function paginar(compras: Compra[], pedida: number, aberto: string | undefined): Pagina<Compra> {
  const totalPaginas = Math.max(1, Math.ceil(compras.length / TAMANHO_PAGINA));
  const posicao = aberto === undefined ? -1 : compras.findIndex((c) => c.id === aberto);
  const pagina = Math.min(posicao >= 0 ? Math.floor(posicao / TAMANHO_PAGINA) + 1 : pedida, totalPaginas);
  return { linhas: compras.slice((pagina - 1) * TAMANHO_PAGINA, pagina * TAMANHO_PAGINA), total: compras.length, pagina, totalPaginas };
}

export async function carregarSuprimentos(ctx: AppContext, pedido: FiltrosSuprimentos): Promise<TelaSuprimentos> {
  return withScope(ctx, async (tx) => {
    const obras = await obrasVisiveis(tx, ctx);
    const obra = escolherObra(obras, pedido.obra);
    if (!obra) return { obras, dados: null };

    const unidades = await unidadesDaObra(tx, ctx, obra.id);
    const etapas = await etapasDaObra(tx, obra.id);
    const f = soDaObra(pedido, { unidades, etapas });
    const recorte = { obraId: obra.id, unidade: f.unidade, etapa: f.etapa };
    const compras = await comprasDaObra(tx, ctx, recorte);
    const aberto = compras.find((c) => c.id === f.aberto)?.id;
    return {
      obras,
      dados: {
        obra,
        filtros: { ...f, aberto },
        unidades,
        etapas,
        resumo: resumirCompras(compras),
        pedidos: paginar(compras.filter((c) => c.tipo === "pedido"), f.pedidos, aberto),
        contratos: paginar(compras.filter((c) => c.tipo === "contrato"), f.contratos, aberto),
        solicitacoes: await solicitacoesDaObra(tx, ctx, obra.id, f.solicitacoes),
        aberta: aberto ? await abrir(tx, ctx, recorte, aberto) : null,
      },
    };
  });
}
