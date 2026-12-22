import { sql } from "drizzle-orm";
import { lerConfig } from "@/features/integracoes/config";
import type { Executor } from "@/features/lancamentos/upsert";
import type { CompraSituacao, CompromissoTipo } from "@/lib/domain";
import { ratear } from "@/lib/rateio";
import { type Adiantamento, type ModoPrevisao, type PrevisaoAberta, contarCompromissos } from "./conta";

/** Na mesma obra pode haver mais de uma integração: vale a regra mais cuidadosa. */
const CUIDADO: ModoPrevisao[] = ["descobrir", "descontar", "somar"];

type LinhaCompromisso = {
  id: string;
  obra_id: string;
  integracao_id: string;
  tipo: CompromissoTipo;
  numero: string;
  fornecedor_origem: string | null;
  fornecedor: string | null;
  situacao: CompraSituacao;
  iniciado: boolean;
  saldo: string;
  titulo_previsao: string | null;
  contrato: string | null;
  config: unknown;
};

const agrupar = <T extends { obra_id: string }>(linhas: T[]): Map<string, T[]> => {
  const grupos = new Map<string, T[]>();
  for (const l of linhas) {
    const grupo = grupos.get(l.obra_id);
    if (grupo) grupo.push(l);
    else grupos.set(l.obra_id, [l]);
  }
  return grupos;
};

const listaDeObras = (obraIds: readonly string[]) => sql`(select x::uuid from jsonb_array_elements_text(${JSON.stringify([...new Set(obraIds)])}::jsonb) as x)`;

/**
 * Apaga as compras das obras que deixaram de estar vinculadas à integração (ou que passaram para outra obra do
 * EVCO): sem o vínculo ninguém mais as atualiza, e elas continuariam somando.
 */
export async function esquecerDesvinculadas(tx: Executor, integracaoId: string): Promise<void> {
  for (const tabela of [sql`compromisso`, sql`solicitacao_compra`]) {
    await tx.execute(sql`delete from ${tabela} t where t.integracao_id = ${integracaoId}::uuid
      and not exists (select 1 from integracao_obra v where v.integracao_id = t.integracao_id and v.id_origem = t.obra_origem and v.obra_id = t.obra_id)`);
  }
}

/**
 * Última leitura de pedidos e contratos de cada obra, para as telas. Nulo = a obra não traz nenhum. A primeira
 * leitura pode ficar pela metade (cota do ERP): se já há compras gravadas, elas somam e a obra conta como lida.
 */
export async function marcarLeitura(tx: Executor, obraIds: readonly string[]): Promise<void> {
  if (obraIds.length === 0) return;
  await tx.execute(sql`update obra o set suprimentos_lido_em = n.em
    from (select x.id, greatest((select max(v.suprimentos_lido_em) from integracao_obra v where v.obra_id = x.id), (select max(c.lido_em) from compromisso c where c.obra_id = x.id)) as em
      from ${listaDeObras(obraIds)} as x(id)) n
    where o.id = n.id and o.suprimentos_lido_em is distinct from n.em`);
}

/**
 * Refaz a parte dos pedidos e contratos que entra no comprometido das obras informadas. Tem de rodar sempre que
 * mudar o que a conta usa: os compromissos, as previsões e os adiantamentos do contas a pagar ou a regra da
 * integração. Obra sem pedido nem contrato não custa nada. Devolve quantos compromissos mudaram.
 */
export async function recalcularCompromissos(tx: Executor, obraIds: readonly string[]): Promise<number> {
  if (obraIds.length === 0) return 0;
  const obras = listaDeObras(obraIds);
  const linhasDe = async <T>(consulta: ReturnType<typeof sql>) => (await tx.execute(consulta)).rows as T[];

  const compromissos = agrupar(
    await linhasDe<LinhaCompromisso>(sql`
      select c.id, c.obra_id, c.integracao_id, c.tipo, c.numero, c.fornecedor_origem, c.fornecedor, c.situacao, c.iniciado,
        c.saldo_centavos as saldo, c.titulo_previsao, c.contrato, i.config
      from compromisso c join integracao i on i.id = c.integracao_id
      where c.obra_id in ${obras} order by c.id`),
  );
  if (compromissos.size === 0) return 0;

  type LinhaTitulo = { obra_id: string; integracao_id: string | null; credor_origem: string | null; contraparte: string | null; valor: string };
  // Só o que o comprometido soma como previsão; o resto não há de onde descontar.
  const previsoes = agrupar(
    await linhasDe<LinhaTitulo & { titulo: string | null; documento: string | null; modulo: string | null }>(sql`
      select obra_id, integracao_id, titulo, documento, modulo_origem as modulo, credor_origem, contraparte, sum(valor_centavos)::bigint as valor
      from lancamento
      where obra_id in ${obras} and tipo = 'custo' and situacao = 'a_realizar' and is_previsao and classe = 'operacional'
      group by obra_id, integracao_id, titulo, documento, modulo_origem, credor_origem, contraparte
      having sum(valor_centavos) > 0
      order by obra_id, integracao_id, titulo, documento`),
  );
  // O adiantamento já está no pago ou no a pagar. Quem o denuncia é o tipo da baixa ou, antes dela (e quando ela é um
  // "Pagamento" comum), o plano financeiro que o Sienge pede para ele. O abatimento na nota o devolve.
  const adiantamentos = agrupar(
    await linhasDe<LinhaTitulo>(sql`
      select obra_id, integracao_id, credor_origem, contraparte, sum(valor)::bigint as valor from (
        select l.obra_id, l.integracao_id, l.credor_origem, l.contraparte, l.valor_centavos as valor from lancamento l join categoria k on k.id = l.categoria_id
        where l.obra_id in ${obras} and l.tipo = 'custo' and l.classe = 'operacional' and not l.is_previsao and (l.tipo_baixa ilike 'adiantamento%' or k.nome ilike '%adiantamento%')
        union all
        select obra_id, integracao_id, credor_origem, contraparte, -valor_centavos from baixa_sem_pagamento
        where obra_id in ${obras} and tipo = 'custo' and tipo_baixa ilike '%adiantamento%'
      ) x group by obra_id, integracao_id, credor_origem, contraparte order by obra_id, credor_origem, contraparte`),
  );
  const fatias = new Map<string, { id: string; saldo: number }[]>();
  for (const f of await linhasDe<{ id: string; compromisso_id: string; saldo: string }>(sql`
    select id, compromisso_id, saldo_centavos as saldo from compromisso_apropriacao where obra_id in ${obras} order by compromisso_id, unidade_codigo, item_codigo`)) {
    fatias.set(f.compromisso_id, [...(fatias.get(f.compromisso_id) ?? []), { id: f.id, saldo: Number(f.saldo) }]);
  }

  const contas: Record<string, string | number>[] = [];
  const partes: { id: string; conta: number }[] = [];
  for (const [obraId, daObra] of compromissos) {
    const modos = new Set(daObra.map((c) => lerConfig(c.config).previsoesSemVinculo));
    const resultado = contarCompromissos(
      daObra.map((c) => ({
        id: c.id,
        tipo: c.tipo,
        integracaoId: c.integracao_id,
        numero: c.numero,
        fornecedorOrigem: c.fornecedor_origem,
        fornecedor: c.fornecedor,
        situacao: c.situacao,
        iniciado: c.iniciado,
        saldo: Number(c.saldo),
        tituloPrevisao: c.titulo_previsao,
        contrato: c.contrato,
      })),
      (previsoes.get(obraId) ?? []).map((p): PrevisaoAberta => ({ integracaoId: p.integracao_id, titulo: p.titulo, documento: p.documento, modulo: p.modulo, credorOrigem: p.credor_origem, contraparte: p.contraparte, valor: Number(p.valor) })),
      (adiantamentos.get(obraId) ?? []).map((a): Adiantamento => ({ integracaoId: a.integracao_id, credorOrigem: a.credor_origem, contraparte: a.contraparte, valor: Number(a.valor) })),
      CUIDADO.find((m) => modos.has(m))!,
    );
    for (const [id, c] of resultado) {
      contas.push({ id, previsto: c.previsto, duvida: c.duvida, adiantado: c.adiantado, no_contrato: c.noContrato, conta: c.conta });
      const dele = fatias.get(id) ?? [];
      ratear(c.conta, dele.map((f) => f.saldo)).forEach((conta, i) => partes.push({ id: dele[i]!.id, conta }));
    }
  }

  await tx.execute(sql`
    update compromisso_apropriacao a set conta_centavos = n.conta, updated_at = now()
    from jsonb_to_recordset(${JSON.stringify(partes)}::jsonb) as n(id uuid, conta bigint)
    where a.id = n.id and a.conta_centavos <> n.conta`);
  const mudaram = await tx.execute(sql`
    update compromisso c set previsto_centavos = n.previsto, duvida_centavos = n.duvida, adiantado_centavos = n.adiantado,
      no_contrato_centavos = n.no_contrato, conta_centavos = n.conta, updated_at = now()
    from jsonb_to_recordset(${JSON.stringify(contas)}::jsonb) as n(id uuid, previsto bigint, duvida bigint, adiantado bigint, no_contrato bigint, conta bigint)
    where c.id = n.id and (c.previsto_centavos, c.duvida_centavos, c.adiantado_centavos, c.no_contrato_centavos, c.conta_centavos)
      is distinct from (n.previsto, n.duvida, n.adiantado, n.no_contrato, n.conta)
    returning c.id`);
  return mudaram.rows.length;
}
