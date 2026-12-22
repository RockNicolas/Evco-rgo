import { type SQL, and, asc, eq, isNull, sql } from "drizzle-orm";
import type { AppContext } from "@/features/auth/context";
import { visivelObra } from "@/features/auth/scope-filters";
import type { CompromissoTipo, CustoNatureza, ObraStatus } from "@/lib/domain";
import { etapa, obra, organization } from "@/server/db/schema";
import type { Tx } from "@/server/db/scope";
import { type Recorte, comBase, doRecorte } from "./base";
import { type LinhaEtapa, type Soma, porCodigo } from "./calculos";
import { SEM_ETAPA } from "./constantes";

/**
 * Leituras de orçado × comprometido × pago sobre a base comum (ver base.ts). Recebem a transação de
 * quem chama: a tela inteira sai de um só instantâneo do banco.
 */
export type RecorteObra = Recorte & { obraId: string };

const n = (v: unknown): number => Number(v ?? 0);
const linhasDe = async <T>(tx: Tx, consulta: SQL) => (await tx.execute(consulta)).rows as T[];

type SomaBruta = { orcado: string; pago: string; a_pagar: string; previsao: string; pedidos: string };
const soma = (r: SomaBruta): Soma => ({ orcado: n(r.orcado), pago: n(r.pago), aPagar: n(r.a_pagar), previsao: n(r.previsao), pedidos: n(r.pedidos) });

/** Orçado, gasto e comprado empilhados, já no recorte: cada linha tem UM dos três, e quem lê soma por grupo. */
function empilhado(r: Recorte, natureza?: CustoNatureza): SQL {
  const colunas = sql`obra_id, natureza, etapa_id, etapa_codigo, etapa_nome, unidade_codigo, unidade_nome, linha, linha_codigo, linha_nome`;
  const recorte = sql`${doRecorte(r)} ${natureza ? sql`and natureza = ${natureza}::custo_natureza` : sql``}`;
  return sql`(
  select ${colunas}, valor as orcado, 0::bigint as pago, 0::bigint as a_pagar, 0::bigint as previsao, 0::bigint as pedidos
  from orcada where ${recorte}
  union all
  select ${colunas}, 0, case when situacao = 'realizado' then valor else 0 end, case when situacao = 'a_realizar' then valor else 0 end,
    case when situacao = 'a_realizar' and is_previsao then valor else 0 end, 0
  from fatia where classe = 'operacional' and ${recorte}
  union all
  select ${colunas}, 0, 0, 0, 0, valor from compra where valor <> 0 and ${recorte}
) x`;
}

const SOMAS = sql`sum(orcado)::bigint as orcado, sum(pago)::bigint as pago, sum(a_pagar)::bigint as a_pagar, sum(previsao)::bigint as previsao, sum(pedidos)::bigint as pedidos`;

/** Uma linha por obra, natureza e etapa de primeiro nível. */
export async function somasPorEtapa(tx: Tx, ctx: AppContext, r: Recorte, natureza?: CustoNatureza): Promise<(LinhaEtapa & { obraId: string })[]> {
  const linhas = await linhasDe<SomaBruta & { obra_id: string; natureza: CustoNatureza; etapa_id: string | null; codigo: string | null; nome: string | null }>(
    tx,
    sql`${comBase(ctx, r)} select obra_id, natureza, etapa_id, max(etapa_codigo) as codigo, max(etapa_nome) as nome, ${SOMAS}
      from ${empilhado(r, natureza)} group by obra_id, natureza, etapa_id`,
  );
  return linhas.map((x) => ({ ...soma(x), obraId: x.obra_id, natureza: x.natureza, etapaId: x.etapa_id, codigo: x.codigo, nome: x.nome ?? "Sem etapa do orçamento" }));
}

export type LinhaUnidade = Soma & { codigo: string; nome: string };

export async function somasPorUnidade(tx: Tx, ctx: AppContext, r: RecorteObra, natureza?: CustoNatureza): Promise<LinhaUnidade[]> {
  const linhas = await linhasDe<SomaBruta & { codigo: string; nome: string | null }>(
    tx,
    sql`${comBase(ctx, r)} select unidade_codigo as codigo, max(unidade_nome) as nome, ${SOMAS} from ${empilhado(r, natureza)} group by unidade_codigo`,
  );
  return linhas.map((x) => ({ ...soma(x), codigo: x.codigo, nome: x.nome ?? (x.codigo === "" ? "Sem unidade" : x.codigo) }));
}

export type LinhaItem = Soma & {
  natureza: CustoNatureza;
  etapaId: string | null;
  /** Chave da linha (ver base.ts): identifica o item na URL e na composição. */
  linha: string;
  codigo: string | null;
  nome: string;
  unidadeCodigo: string;
  unidadeNome: string | null;
};

/** O que há dentro das etapas do recorte: itens por unidade, subetapas ou categorias. */
export async function linhasDoOrcamento(tx: Tx, ctx: AppContext, r: RecorteObra, natureza?: CustoNatureza): Promise<LinhaItem[]> {
  const linhas = await linhasDe<
    SomaBruta & { natureza: CustoNatureza; etapa_id: string | null; linha: string; codigo: string | null; nome: string; unidade: string; unidade_nome: string | null }
  >(
    tx,
    sql`${comBase(ctx, r)} select natureza, etapa_id, linha, max(linha_codigo) as codigo, max(linha_nome) as nome, max(unidade_codigo) as unidade, max(unidade_nome) as unidade_nome, ${SOMAS}
      from ${empilhado(r, natureza)} group by natureza, etapa_id, linha`,
  );
  return linhas.map((x) => ({
    ...soma(x),
    natureza: x.natureza,
    etapaId: x.etapa_id,
    linha: x.linha,
    codigo: x.codigo,
    nome: x.nome,
    unidadeCodigo: x.unidade,
    unidadeNome: x.unidade_nome,
  }));
}

export type DocumentoDaLinha = {
  chave: string;
  documento: string | null;
  titulo: string | null;
  parcela: string | null;
  contraparte: string | null;
  descricao: string | null;
  /** Pagamento, vencimento, próxima entrega do pedido ou fim do contrato, conforme `contaComo`. */
  data: string | null;
  contaComo: "pago" | "a_pagar" | "previsao" | CompromissoTipo;
  /** Valor do documento nesta obra; do pedido ou contrato, o saldo que entra no comprometido. */
  cheio: number;
  /** Parte que entra na linha escolhida. */
  entra: number;
};

const MAX_DOCUMENTOS = 200;

/** Documentos que formam o comprometido de uma linha, com o valor cheio e a parte que entra nela. */
export async function documentosDaLinha(
  tx: Tx,
  ctx: AppContext,
  r: RecorteObra,
  alvo: { linha: string; etapa: string; natureza: CustoNatureza },
): Promise<{ documentos: DocumentoDaLinha[]; total: number }> {
  const doAlvo = sql`linha = ${alvo.linha} and natureza = ${alvo.natureza}::custo_natureza and ${doRecorte({ unidade: r.unidade, etapa: alvo.etapa })}`;
  const linhas = await linhasDe<{
    chave: string; documento: string | null; titulo: string | null; parcela: string | null; contraparte: string | null; descricao: string | null;
    data: string | null; conta_como: DocumentoDaLinha["contaComo"]; cheio: string; entra: string; total: number;
  }>(
    tx,
    sql`${comBase(ctx, r)}
      select *, (count(*) over ())::int as total from (
        select documento_chave as chave, max(documento) as documento, max(titulo) as titulo, max(parcela) as parcela, max(contraparte) as contraparte, max(descricao) as descricao,
          to_char(case when situacao = 'realizado' then pago_em else vencimento end, 'YYYY-MM-DD') as data,
          case when situacao = 'realizado' then 'pago' when is_previsao then 'previsao' else 'a_pagar' end as conta_como,
          sum(valor)::bigint as cheio, sum(valor) filter (where ${doAlvo})::bigint as entra
        from fatia
        where classe = 'operacional' and documento_chave in (select documento_chave from fatia where classe = 'operacional' and ${doAlvo})
        group by documento_chave, 7, 8
        having sum(valor) filter (where ${doAlvo}) is not null
        union all
        select compromisso_id::text, max(numero), null, null, max(fornecedor), max(descricao), to_char(max(prazo), 'YYYY-MM-DD'), max(tipo::text),
          sum(valor)::bigint, sum(valor) filter (where ${doAlvo})::bigint
        from compra where valor <> 0 group by compromisso_id having sum(valor) filter (where ${doAlvo}) is not null
      ) x
      order by data desc nulls first, abs(entra) desc, chave
      limit ${MAX_DOCUMENTOS}`,
  );
  return {
    documentos: linhas.map((x) => ({
      chave: x.chave,
      documento: x.documento,
      titulo: x.titulo,
      parcela: x.parcela,
      contraparte: x.contraparte,
      descricao: x.descricao,
      data: x.data,
      contaComo: x.conta_como,
      cheio: n(x.cheio),
      entra: n(x.entra),
    })),
    total: linhas[0]?.total ?? 0,
  };
}

export type Unidade = { codigo: string; nome: string };

/** Unidades construtivas da obra: as do orçamento e as que aparecem na apropriação dos custos e das compras. */
export async function unidadesDaObra(tx: Tx, ctx: AppContext, obraId: string): Promise<Unidade[]> {
  return linhasDe<Unidade>(
    tx,
    sql`${comBase(ctx, { obraId })}
      select codigo, coalesce(max(nome), codigo) as nome from (
        select unidade_codigo as codigo, unidade_nome as nome from orcada
        union all
        select unidade_codigo, unidade_nome from fatia
        union all
        select unidade_codigo, unidade_nome from compra
      ) x where codigo <> '' group by codigo order by 2`,
  );
}

export type EtapaOpcao = { id: string; codigo: string; nome: string };

/** Etapas de primeiro nível, para o filtro das telas. */
export async function etapasDaObra(tx: Tx, obraId: string): Promise<EtapaOpcao[]> {
  const etapas = await tx.select({ id: etapa.id, codigo: etapa.codigo, nome: etapa.nome }).from(etapa).where(and(eq(etapa.obraId, obraId), isNull(etapa.paiId)));
  return etapas.sort(porCodigo);
}

/** Ao trocar de obra, a unidade e a etapa da anterior ficam na URL: aqui elas deixam de valer. */
export function soDaObra<T extends { unidade?: string; etapa?: string }>(f: T, op: { unidades: Unidade[]; etapas: EtapaOpcao[] }): T {
  return {
    ...f,
    unidade: op.unidades.some((u) => u.codigo === f.unidade) ? f.unidade : undefined,
    etapa: f.etapa === SEM_ETAPA || op.etapas.some((e) => e.id === f.etapa) ? f.etapa : undefined,
  };
}

export type ObraEscolhida = {
  id: string;
  codigo: string;
  nome: string;
  status: ObraStatus;
  empresaId: string;
  empresaNome: string;
  dataInicio: string | null;
  dataFimPrevista: string | null;
  receitaContratadaCentavos: number | null;
  erpLidoEm: Date | null;
  /** Última leitura de pedidos e contratos. null = a obra não traz nenhum: o comprometido dela é só o contas a pagar. */
  suprimentosLidoEm: Date | null;
};

/** As obras que o usuário enxerga, na ordem dos seletores. */
export async function obrasVisiveis(tx: Tx, ctx: AppContext): Promise<ObraEscolhida[]> {
  return tx
    .select({
      id: obra.id,
      codigo: obra.codigo,
      nome: obra.nome,
      status: obra.status,
      empresaId: obra.empresaId,
      empresaNome: organization.name,
      dataInicio: obra.dataInicio,
      dataFimPrevista: obra.dataFimPrevista,
      receitaContratadaCentavos: obra.receitaContratadaCentavos,
      erpLidoEm: obra.erpLidoEm,
      suprimentosLidoEm: obra.suprimentosLidoEm,
    })
    .from(obra)
    .innerJoin(organization, eq(organization.id, obra.empresaId))
    .where(visivelObra(ctx, obra))
    .orderBy(asc(organization.name), asc(obra.codigo));
}

/** A obra pedida na URL ou, sem pedido, a primeira em andamento. null = a pedida não existe para este usuário. */
export function escolherObra(obras: ObraEscolhida[], id: string | undefined): ObraEscolhida | null {
  if (id) return obras.find((o) => o.id === id) ?? null;
  return obras.find((o) => o.status === "ativa") ?? obras[0] ?? null;
}
