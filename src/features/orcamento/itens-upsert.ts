import { sql } from "drizzle-orm";
import { CONTAGEM_ZERO, type ContagemConjunto, type Executor, somarContagens } from "@/features/lancamentos/upsert";

export type OrcamentoItemUpsert = {
  obraId: string;
  versao: number;
  unidadeCodigo: string;
  unidadeNome: string | null;
  /** Posição na EDT, ex.: "01.02.003". */
  codigo: string;
  descricao: string | null;
  agrupador: boolean;
  unidadeMedida: string | null;
  quantidade: number | null;
  valorCentavos: number;
  planejadoBps: number | null;
  medidoBps: number | null;
  itemOrigem: string | null;
  /** Único por empresa+origem. */
  idOrigem: string;
};

const TAMANHO_LOTE = 500;

/** Grava os itens do orçamento de forma idempotente (chave: empresa, origem, id_origem). */
export async function upsertOrcamentoItens(
  tx: Executor,
  destino: { empresaId: string; origem: "planilha" | "erp" },
  itens: OrcamentoItemUpsert[],
): Promise<ContagemConjunto> {
  let total = CONTAGEM_ZERO;
  for (let i = 0; i < itens.length; i += TAMANHO_LOTE) {
    const lote = itens.slice(i, i + TAMANHO_LOTE);
    const linhas = JSON.stringify(
      lote.map((o) => ({
        obra_id: o.obraId,
        versao: o.versao,
        unidade_codigo: o.unidadeCodigo,
        unidade_nome: o.unidadeNome,
        codigo: o.codigo,
        descricao: o.descricao,
        agrupador: o.agrupador,
        unidade_medida: o.unidadeMedida,
        quantidade: o.quantidade,
        valor: o.valorCentavos,
        planejado_bps: o.planejadoBps,
        medido_bps: o.medidoBps,
        item_origem: o.itemOrigem,
        id_origem: o.idOrigem,
      })),
    );
    const r = await tx.execute(sql`
      insert into orcamento_item
        (empresa_id, obra_id, versao, vigente, unidade_codigo, unidade_nome, codigo, descricao, agrupador, unidade_medida, quantidade,
         valor_orcado_centavos, planejado_bps, medido_bps, origem, item_origem, id_origem)
      select ${destino.empresaId}, n.obra_id, n.versao, true, n.unidade_codigo, n.unidade_nome, n.codigo, n.descricao, n.agrupador, n.unidade_medida,
         n.quantidade, n.valor, n.planejado_bps, n.medido_bps, ${destino.origem}::origem, n.item_origem, n.id_origem
      from jsonb_to_recordset(${linhas}::jsonb) as n(obra_id uuid, versao int, unidade_codigo text, unidade_nome text, codigo text,
        descricao text, agrupador boolean, unidade_medida text, quantidade numeric, valor bigint, planejado_bps int, medido_bps int,
        item_origem text, id_origem text)
      on conflict (empresa_id, origem, id_origem) where id_origem is not null
      do update set
        obra_id = excluded.obra_id, versao = excluded.versao, unidade_codigo = excluded.unidade_codigo, unidade_nome = excluded.unidade_nome,
        codigo = excluded.codigo, descricao = excluded.descricao, agrupador = excluded.agrupador, unidade_medida = excluded.unidade_medida,
        quantidade = excluded.quantidade, valor_orcado_centavos = excluded.valor_orcado_centavos,
        planejado_bps = excluded.planejado_bps, medido_bps = excluded.medido_bps, item_origem = excluded.item_origem, updated_at = now()
      where (orcamento_item.obra_id, orcamento_item.versao, orcamento_item.unidade_codigo, orcamento_item.unidade_nome, orcamento_item.codigo,
             orcamento_item.descricao, orcamento_item.agrupador, orcamento_item.unidade_medida, orcamento_item.quantidade,
             orcamento_item.valor_orcado_centavos, orcamento_item.planejado_bps, orcamento_item.medido_bps, orcamento_item.item_origem)
        is distinct from
            (excluded.obra_id, excluded.versao, excluded.unidade_codigo, excluded.unidade_nome, excluded.codigo,
             excluded.descricao, excluded.agrupador, excluded.unidade_medida, excluded.quantidade,
             excluded.valor_orcado_centavos, excluded.planejado_bps, excluded.medido_bps, excluded.item_origem)
      returning (xmax = 0) as inserido`);
    const retornadas = r.rows as { inserido: boolean }[];
    const inseridos = retornadas.filter((x) => x.inserido).length;
    total = somarContagens(total, { inseridos, atualizados: retornadas.length - inseridos, inalterados: lote.length - retornadas.length });
  }
  return total;
}
