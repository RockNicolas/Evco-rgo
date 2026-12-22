import { sql } from "drizzle-orm";
import type { LancamentoTipo } from "@/lib/domain";
import type { ConsultaLancamentos, ParcelaErp } from "../erp/tipos";
import { type ContextoSync, type Tx, listaTexto } from "./contexto";

/**
 * Guarda as baixas que não são pagamento das parcelas lidas agora e tira as que o ERP não mostra mais.
 * Como nos lançamentos, a leitura por pagamento só responde pelas baixas do período consultado.
 */
export async function gravarBaixasFora(tx: Tx, c: ContextoSync, tipo: LancamentoTipo, parcelas: ParcelaErp[], consulta: ConsultaLancamentos): Promise<void> {
  const prefixo = tipo === "custo" ? "out" : "inc";
  const linhas = parcelas.flatMap((p) =>
    p.baixasFora.flatMap((b) =>
      b.partes.flatMap((parte) => {
        const obraId = c.obras.get(parte.obraOrigemId);
        if (!obraId) return [];
        const { titulo, parcela } = p.documento;
        return [
          {
            obra_id: obraId,
            titulo,
            parcela,
            tipo_baixa: b.tipo,
            data_baixa: b.data,
            valor_centavos: parte.valorCentavos,
            contraparte: p.contraparte,
            credor_origem: p.credorOrigem,
            documento: p.numeroDocumento,
            id_origem: `${prefixo}:${titulo}/${parcela}:${b.chave}:${parte.obraOrigemId}`,
          },
        ];
      }),
    ),
  );

  const lidas = JSON.stringify(parcelas.map((p) => p.documento));
  const alcance = consulta.criterio === "pagamento" ? sql`and b.data_baixa between ${consulta.periodo.inicio}::date and ${consulta.periodo.fim}::date` : sql``;
  await tx.execute(sql`
    delete from baixa_sem_pagamento b using jsonb_to_recordset(${lidas}::jsonb) as d(titulo text, parcela text)
    where b.integracao_id = ${c.integracaoId}::uuid and b.tipo = ${tipo}::lancamento_tipo
      and b.titulo = d.titulo and b.parcela = d.parcela ${alcance}
      and b.id_origem not in ${listaTexto(linhas.map((l) => l.id_origem))}`);
  if (linhas.length === 0) return;

  await tx.execute(sql`
    insert into baixa_sem_pagamento
      (empresa_id, obra_id, integracao_id, tipo, titulo, parcela, tipo_baixa, data_baixa, valor_centavos, contraparte, credor_origem, documento, id_origem)
    select ${c.empresaId}, n.obra_id, ${c.integracaoId}::uuid, ${tipo}::lancamento_tipo, n.titulo, n.parcela, n.tipo_baixa, n.data_baixa, n.valor_centavos, n.contraparte, n.credor_origem, n.documento, n.id_origem
    from jsonb_to_recordset(${JSON.stringify(linhas)}::jsonb) as n(obra_id uuid, titulo text, parcela text, tipo_baixa text, data_baixa date,
      valor_centavos bigint, contraparte text, credor_origem text, documento text, id_origem text)
    on conflict (integracao_id, id_origem) do update set
      obra_id = excluded.obra_id, tipo_baixa = excluded.tipo_baixa, data_baixa = excluded.data_baixa, valor_centavos = excluded.valor_centavos,
      contraparte = excluded.contraparte, credor_origem = excluded.credor_origem, documento = excluded.documento, updated_at = now()
    where (baixa_sem_pagamento.obra_id, baixa_sem_pagamento.tipo_baixa, baixa_sem_pagamento.data_baixa, baixa_sem_pagamento.valor_centavos, baixa_sem_pagamento.contraparte, baixa_sem_pagamento.credor_origem, baixa_sem_pagamento.documento)
      is distinct from (excluded.obra_id, excluded.tipo_baixa, excluded.data_baixa, excluded.valor_centavos, excluded.contraparte, excluded.credor_origem, excluded.documento)`);
}
