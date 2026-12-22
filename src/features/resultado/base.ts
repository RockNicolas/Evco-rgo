import { type AnyColumn, type SQL, and, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { AppContext } from "@/features/auth/context";
import { visivelPorObra } from "@/features/auth/scope-filters";
import { compromisso, etapa, lancamento, orcamento, orcamentoItem } from "@/server/db/schema";
import { SEM_ETAPA } from "./constantes";
import { edtSql } from "./edt";

/**
 * Base comum dos painéis, Orçamento, Suprimentos, Contas a pagar e Contas pagas: as mesmas três tabelas
 * virtuais em todas as telas, para um número nunca depender de onde é lido.
 *
 * - `fatia`: cada custo, já dividido pela apropriação (unidade construtiva + item do orçamento). Custo
 *   sem apropriação é uma fatia só. A soma das fatias é a soma dos lançamentos, centavo a centavo.
 * - `compra`: o saldo de cada pedido e contrato, dividido do mesmo jeito. `valor` é só a parte que ainda não
 *   está em `fatia` (ver features/suprimentos/conta.ts), então as duas podem ser somadas; `saldo` é tudo o
 *   que falta entregar ou medir.
 * - `orcada`: cada linha do orçamento vigente. Quando o ERP mandou os itens, valem os itens; senão, o
 *   resumo por etapa e categoria.
 *
 * As três trazem a ETAPA (de primeiro nível), a NATUREZA e a chave da LINHA em que o valor se compara:
 *   i:<unidade>:<EDT>        item do orçamento
 *   e:<etapa>                subetapa (quem não tem itens)
 *   c:<unidade>:<categoria>  custo ou orçamento sem item: compara pela categoria
 *   p:<unidade>              pedido ou contrato sem item: não tem categoria
 *
 * Natureza: a da etapa; sem etapa, a da categoria; pedido e contrato sem etapa são custo direto.
 */
export type Recorte = {
  empresaId?: string;
  obraId?: string;
  /** Código da unidade construtiva. */
  unidade?: string;
  /** Id da etapa de primeiro nível, ou SEM_ETAPA. */
  etapa?: string;
};

type Escopo = Pick<AppContext, "isAdmin" | "empresaIds" | "obraIds">;

const e = alias(etapa, "e");
const i = alias(orcamentoItem, "i");
const o = alias(orcamento, "o");
const l = alias(lancamento, "l");
const k = alias(compromisso, "k");

/** O que o usuário enxerga, com os filtros de empresa e obra da tela. */
export function daCarteira(ctx: Escopo, r: Pick<Recorte, "empresaId" | "obraId">, t: { empresaId: AnyColumn; obraId: AnyColumn }): SQL {
  return and(visivelPorObra(ctx, t), r.empresaId ? eq(t.empresaId, r.empresaId) : undefined, r.obraId ? eq(t.obraId, r.obraId) : undefined) ?? sql`true`;
}

/** Filtro de unidade e etapa sobre `fatia`, `compra` ou `orcada`. */
export function doRecorte(r: Pick<Recorte, "unidade" | "etapa">): SQL {
  return (
    and(
      r.unidade === undefined ? undefined : sql`unidade_codigo = ${r.unidade}`,
      r.etapa === undefined ? undefined : r.etapa === SEM_ETAPA ? sql`etapa_id is null` : sql`etapa_id = ${r.etapa}::uuid`,
    ) ?? sql`true`
  );
}

/** Cabeçalho `with recursive ...` das consultas que leem `fatia`, `compra` e/ou `orcada`. */
export function comBase(ctx: Escopo, r: Pick<Recorte, "empresaId" | "obraId">): SQL {
  return sql`with recursive
    etapas as (
      select e.id, e.obra_id, e.pai_id, e.codigo, e.nome, e.natureza from etapa e where ${daCarteira(ctx, r, e)}
    ),
    raiz as (
      select id, id as raiz_id from etapas where pai_id is null
      union all
      select f.id, r.raiz_id from etapas f join raiz r on r.id = f.pai_id
    ),
    etapa_edt as (
      select distinct on (obra_id, edt) * from (select *, ${edtSql(sql`codigo`)} as edt from etapas) x
      order by obra_id, edt, length(codigo) desc
    ),
    itens as (
      select i.*, ${edtSql(sql`i.codigo`)} as edt from orcamento_item i where i.vigente and ${daCarteira(ctx, r, i)}
    ),
    item_origem as (
      select distinct on (obra_id, unidade_codigo, item_origem) obra_id, unidade_codigo, item_origem, codigo, edt, descricao
      from itens where item_origem is not null order by obra_id, unidade_codigo, item_origem, agrupador
    ),
    item_edt as (
      select distinct on (obra_id, unidade_codigo, edt) obra_id, unidade_codigo, edt, codigo, descricao
      from itens order by obra_id, unidade_codigo, edt, agrupador
    ),
    com_itens as (
      select distinct obra_id, split_part(id_origem, ':', 1) as integracao, split_part(id_origem, ':', 3) as obra_origem from itens where origem = 'erp'
    ),
    orcada as (
      select i.obra_id, i.unidade_codigo, i.unidade_nome,
        'i:' || i.unidade_codigo || ':' || i.edt as linha, i.codigo as linha_codigo, coalesce(i.descricao, 'Item ' || i.codigo) as linha_nome,
        ei.id as etapa_id, ei.codigo as etapa_codigo, ei.nome as etapa_nome, coalesce(ei.natureza, 'direto') as natureza,
        i.valor_orcado_centavos as valor
      from itens i
      left join etapa_edt ei on ei.obra_id = i.obra_id and ei.edt = split_part(i.edt, '.', 1)
      where not i.agrupador
      union all
      select o.obra_id, '', null,
        case when o.etapa_id <> rz.raiz_id then 'e:' || o.etapa_id else 'c::' || coalesce(o.categoria_id::text, '') end,
        case when o.etapa_id <> rz.raiz_id then es.codigo end,
        case when o.etapa_id <> rz.raiz_id then es.nome else coalesce(c.nome, o.descricao, 'Sem categoria') end,
        er.id, er.codigo, er.nome, coalesce(er.natureza, c.natureza, 'direto'),
        o.valor_previsto_centavos
      from orcamento o
      left join categoria c on c.id = o.categoria_id
      left join raiz rz on rz.id = o.etapa_id
      left join etapas er on er.id = rz.raiz_id
      left join etapas es on es.id = o.etapa_id
      where o.vigente and ${daCarteira(ctx, r, o)}
        and not (o.origem = 'erp' and exists (
          select 1 from com_itens x
          where x.obra_id = o.obra_id and x.integracao = split_part(o.id_origem, ':', 1) and x.obra_origem = split_part(o.id_origem, ':', 3)))
    ),
    fatia as (
      select l.empresa_id, l.obra_id, l.situacao, l.classe, l.is_previsao, l.movimenta_caixa,
        coalesce(l.integracao_id || ':' || l.titulo || '/' || l.parcela, l.id::text) as documento_chave,
        l.titulo, l.parcela, l.documento, l.contraparte, l.descricao,
        l.data_vencimento as vencimento, coalesce(l.data_liquidacao, l.data_competencia) as pago_em, l.data_competencia as competencia,
        l.modulo_origem as modulo, c.grupo,
        coalesce(a.unidade_codigo, '') as unidade_codigo, a.unidade_nome,
        case
          when a.item_codigo <> '' then 'i:' || a.unidade_codigo || ':' || coalesce(io.edt, ${edtSql(sql`a.item_codigo`)})
          when l.etapa_id <> rz.raiz_id then 'e:' || l.etapa_id
          else 'c:' || coalesce(a.unidade_codigo, '') || ':' || l.categoria_id
        end as linha,
        case when a.item_codigo <> '' then coalesce(io.codigo, ic.codigo, a.item_codigo) when l.etapa_id <> rz.raiz_id then es.codigo end as linha_codigo,
        case
          when a.item_codigo <> '' then coalesce(a.item_nome, io.descricao, ic.descricao, 'Item ' || a.item_codigo)
          when l.etapa_id <> rz.raiz_id then es.nome
          else c.nome
        end as linha_nome,
        case when a.item_codigo <> '' then coalesce(a.item_nome, io.descricao, ic.descricao, c.nome) else c.nome end as referente,
        coalesce(ei.id, er.id) as etapa_id, coalesce(ei.codigo, er.codigo) as etapa_codigo, coalesce(ei.nome, er.nome) as etapa_nome,
        coalesce(ei.natureza, er.natureza, c.natureza) as natureza,
        coalesce(a.valor_centavos, l.valor_centavos) as valor
      from lancamento l
      join categoria c on c.id = l.categoria_id
      left join lancamento_apropriacao a on a.lancamento_id = l.id
      left join item_origem io on io.obra_id = l.obra_id and io.unidade_codigo = a.unidade_codigo and io.item_origem = a.item_codigo
      left join item_edt ic on io.edt is null and ic.obra_id = l.obra_id and ic.unidade_codigo = a.unidade_codigo and ic.edt = ${edtSql(sql`a.item_codigo`)}
      left join etapa_edt ei on a.item_codigo <> '' and ei.obra_id = l.obra_id and ei.edt = split_part(coalesce(io.edt, ${edtSql(sql`a.item_codigo`)}), '.', 1)
      left join raiz rz on rz.id = l.etapa_id
      left join etapas er on er.id = rz.raiz_id
      left join etapas es on es.id = l.etapa_id
      where l.tipo = 'custo' and ${daCarteira(ctx, r, l)}
    ),
    nome_unidade as (
      select distinct on (obra_id, unidade_codigo) obra_id, unidade_codigo, unidade_nome from itens where unidade_nome is not null order by obra_id, unidade_codigo
    ),
    compra as (
      select k.id as compromisso_id, k.obra_id, k.tipo, k.numero, k.fornecedor, k.descricao, k.data, k.prazo,
        a.unidade_codigo, coalesce(a.unidade_nome, un.unidade_nome) as unidade_nome,
        case when a.item_codigo <> '' then 'i:' || a.unidade_codigo || ':' || coalesce(io.edt, ${edtSql(sql`a.item_codigo`)}) else 'p:' || a.unidade_codigo end as linha,
        case when a.item_codigo <> '' then coalesce(io.codigo, ic.codigo, a.item_codigo) end as linha_codigo,
        case when a.item_codigo <> '' then coalesce(io.descricao, ic.descricao, 'Item ' || a.item_codigo) else 'Pedidos e contratos sem item' end as linha_nome,
        ei.id as etapa_id, ei.codigo as etapa_codigo, ei.nome as etapa_nome, coalesce(ei.natureza, 'direto') as natureza,
        a.saldo_centavos as saldo, a.conta_centavos as valor
      from compromisso k
      join compromisso_apropriacao a on a.compromisso_id = k.id
      left join nome_unidade un on un.obra_id = k.obra_id and un.unidade_codigo = a.unidade_codigo
      left join item_origem io on io.obra_id = k.obra_id and io.unidade_codigo = a.unidade_codigo and io.item_origem = a.item_codigo
      left join item_edt ic on io.edt is null and ic.obra_id = k.obra_id and ic.unidade_codigo = a.unidade_codigo and ic.edt = ${edtSql(sql`a.item_codigo`)}
      left join etapa_edt ei on a.item_codigo <> '' and ei.obra_id = k.obra_id and ei.edt = split_part(coalesce(io.edt, ${edtSql(sql`a.item_codigo`)}), '.', 1)
      where ${daCarteira(ctx, r, k)}
    )`;
}
