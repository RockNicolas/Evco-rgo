import { sql } from "drizzle-orm";
import type { ConfigIntegracao } from "./config";
import type { CotaDiaria } from "./erp/contador";
import type { Db } from "./sincronizacao/contexto";

/**
 * Tetos do dia e o que já foi gasto hoje (Brasília) em todas as integrações do mesmo endereço: a cota é do cliente no
 * ERP. A sincronização e a tela leem daqui, com a conexão do sistema: pelo escopo de quem está logado, a conta sairia
 * menor quando outra empresa usa o mesmo endereço.
 */
export async function cotasDoDia(db: Db, erp: string, endereco: string, config: ConfigIntegracao): Promise<Record<"rest" | "bulk", CotaDiaria>> {
  const [r] = (
    await db.execute(sql`
      select coalesce(sum(s.chamadas_bulk), 0)::int as bulk, coalesce(sum(s.chamadas_rest), 0)::int as rest
      from sincronizacao s join integracao i on i.id = s.integracao_id
      where i.erp = ${erp}::erp and lower(i.endereco) = lower(${endereco})
        and s.iniciada_em >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'`)
  ).rows as { bulk: number; rest: number }[];
  return { bulk: { limite: config.limiteBulkDia, usadasHoje: r?.bulk ?? 0 }, rest: { limite: config.limiteRestDia, usadasHoje: r?.rest ?? 0 } };
}
