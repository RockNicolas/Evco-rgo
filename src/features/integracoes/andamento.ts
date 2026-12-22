import { and, eq, sql } from "drizzle-orm";
import { integracaoObra, sincronizacao } from "@/server/db/schema";
import type { Tx } from "@/server/db/scope";

/** Execução que não terminou nesse tempo caiu no meio: a próxima a dá por encerrada. */
export const EXECUCAO_PRESA_MINUTOS = 30;

/** O ERP está sendo lido agora para esta obra: os números dela podem estar pela metade. Só o administrador enxerga. */
export async function sincronizandoObra(tx: Tx, obraId: string): Promise<boolean> {
  const [viva] = await tx
    .select({ id: sincronizacao.id })
    .from(sincronizacao)
    .innerJoin(integracaoObra, eq(integracaoObra.integracaoId, sincronizacao.integracaoId))
    .where(and(eq(integracaoObra.obraId, obraId), eq(sincronizacao.status, "executando"), sql`${sincronizacao.iniciadaEm} > now() - ${EXECUCAO_PRESA_MINUTOS} * interval '1 minute'`))
    .limit(1);
  return viva !== undefined;
}
