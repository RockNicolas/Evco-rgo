import { sql } from "drizzle-orm";
import { ratear } from "@/lib/rateio";
import type { DestinoUpsert, Executor } from "./upsert";

/** Parte de um lançamento apropriada a uma unidade construtiva e a um item do orçamento. */
export type ParteApropriacao = {
  unidadeCodigo: string;
  unidadeNome: string | null;
  itemCodigo: string;
  itemNome: string | null;
  /** Percentual (0–100) informado na origem. */
  percentual: number;
};

export type FatiaApropriacao = Omit<ParteApropriacao, "percentual"> & { percentualBps: number; valorCentavos: number };

/**
 * Divide o valor de um lançamento entre as partes, na proporção dos percentuais. A soma das fatias é
 * sempre o valor do lançamento, mesmo quando os percentuais não somam 100 (a parcela pode estar
 * dividida com outra obra, que fica com o próprio lançamento).
 */
export function apropriar(valorCentavos: number, partes: ParteApropriacao[]): FatiaApropriacao[] {
  const unicas = new Map<string, ParteApropriacao>();
  for (const p of partes) {
    const chave = `${p.unidadeCodigo}|${p.itemCodigo}`;
    const atual = unicas.get(chave);
    unicas.set(chave, atual ? { ...atual, percentual: atual.percentual + p.percentual } : p);
  }
  const lista = [...unicas.values()];
  const valores = ratear(valorCentavos, lista.map((p) => Math.max(0, p.percentual)));
  return lista
    .map(({ percentual, ...p }, i) => ({ ...p, percentualBps: Math.round(percentual * 100), valorCentavos: valores[i]! }))
    .filter((f) => f.valorCentavos !== 0);
}

const TAMANHO_LOTE = 500;

/**
 * Troca a apropriação dos lançamentos informados pela que veio da origem (lista vazia = o lançamento
 * deixou de ter apropriação). Só mexe no que mudou; devolve quantas fatias foram gravadas ou apagadas.
 */
export async function gravarApropriacoes(
  tx: Executor,
  destino: Pick<DestinoUpsert, "empresaId" | "origem" | "integracaoId">,
  itens: { idOrigem: string; fatias: FatiaApropriacao[] }[],
): Promise<number> {
  let mudancas = 0;
  for (let i = 0; i < itens.length; i += TAMANHO_LOTE) {
    const lote = itens.slice(i, i + TAMANHO_LOTE);
    const ids = JSON.stringify(lote.map((l) => l.idOrigem));
    const fatias = JSON.stringify(
      lote.flatMap((l) =>
        l.fatias.map((f) => ({
          id_origem: l.idOrigem,
          unidade_codigo: f.unidadeCodigo,
          unidade_nome: f.unidadeNome,
          item_codigo: f.itemCodigo,
          item_nome: f.itemNome,
          percentual_bps: f.percentualBps,
          valor_centavos: f.valorCentavos,
        })),
      ),
    );
    const doDestino = sql`l.empresa_id = ${destino.empresaId} and l.origem = ${destino.origem}::origem and l.integracao_id is not distinct from ${destino.integracaoId}::uuid`;

    const apagadas = await tx.execute(sql`
      delete from lancamento_apropriacao a
      using lancamento l
      where l.id = a.lancamento_id and ${doDestino}
        and l.id_origem in (select jsonb_array_elements_text(${ids}::jsonb))
        and not exists (
          select 1 from jsonb_to_recordset(${fatias}::jsonb) as n(id_origem text, unidade_codigo text, item_codigo text)
          where n.id_origem = l.id_origem and n.unidade_codigo = a.unidade_codigo and n.item_codigo = a.item_codigo)
      returning a.id`);

    const gravadas = await tx.execute(sql`
      insert into lancamento_apropriacao
        (empresa_id, obra_id, lancamento_id, unidade_codigo, unidade_nome, item_codigo, item_nome, percentual_bps, valor_centavos)
      select l.empresa_id, l.obra_id, l.id, n.unidade_codigo, n.unidade_nome, n.item_codigo, n.item_nome, n.percentual_bps, n.valor_centavos
      from jsonb_to_recordset(${fatias}::jsonb)
        as n(id_origem text, unidade_codigo text, unidade_nome text, item_codigo text, item_nome text, percentual_bps int, valor_centavos bigint)
      join lancamento l on l.id_origem = n.id_origem and ${doDestino}
      on conflict (lancamento_id, unidade_codigo, item_codigo)
      do update set unidade_nome = excluded.unidade_nome, item_nome = excluded.item_nome,
        percentual_bps = excluded.percentual_bps, valor_centavos = excluded.valor_centavos, updated_at = now()
      where (lancamento_apropriacao.unidade_nome, lancamento_apropriacao.item_nome, lancamento_apropriacao.percentual_bps, lancamento_apropriacao.valor_centavos)
        is distinct from (excluded.unidade_nome, excluded.item_nome, excluded.percentual_bps, excluded.valor_centavos)
      returning id`);
    mudancas += apagadas.rows.length + gravadas.rows.length;
  }
  return mudancas;
}
