import { sql } from "drizzle-orm";
import { type Database, getDb } from "./client";

/**
 * Escopo de acesso de uma requisição. É traduzido em variáveis de transação (app.*) lidas pelas
 * políticas de RLS (ver drizzle/0002_rls_tenant.sql).
 */
export type TenantScope = {
  isAdmin: boolean;
  /** Empresas em que o usuário tem papel "empresa" (vê a empresa inteira). */
  empresaIds: readonly string[];
  /** Todas as empresas de que o usuário é membro (papel "empresa" ou "cliente"). */
  membroEmpresaIds: readonly string[];
  /** Obras liberadas individualmente (papel "cliente"). */
  obraIds: readonly string[];
};

export type { Database };
export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

function joinIds(ids: readonly string[]): string {
  for (const id of ids) {
    // Os ids vão numa lista separada por vírgula; um id com vírgula quebraria o isolamento.
    if (id.includes(",") || id.length === 0) {
      throw new Error("Id inválido no escopo de acesso");
    }
  }
  return ids.join(",");
}

/**
 * ÚNICA porta de entrada para consultar tabelas de domínio. Abre uma transação, assume o papel
 * `rgo_app` (sujeito a RLS) e injeta o escopo do usuário. Sem escopo, o banco nega tudo.
 *
 * Mesmo com RLS, as consultas devem filtrar por empresa/obra explicitamente: o RLS é a rede
 * de segurança contra esquecimento, não a regra de negócio.
 */
export async function withScope<T>(
  scope: TenantScope,
  fn: (tx: Tx) => Promise<T>,
  db: Database = getDb(),
): Promise<T> {
  const empresaIds = joinIds(scope.empresaIds);
  const membroEmpresaIds = joinIds(scope.membroEmpresaIds);
  const obraIds = joinIds(scope.obraIds);

  return db.transaction(async (tx) => {
    // JIT: nas consultas das telas, o Postgres gastava mais tempo compilando do que lendo.
    await tx.execute(sql`select
      set_config('app.is_admin', ${scope.isAdmin ? "true" : "false"}, true),
      set_config('app.empresa_ids', ${empresaIds}, true),
      set_config('app.membro_empresa_ids', ${membroEmpresaIds}, true),
      set_config('app.obra_ids', ${obraIds}, true),
      set_config('jit', 'off', true)`);
    await tx.execute(sql`set local role rgo_app`);
    // Uma empresa só: a sessão entra no schema dela. As tabelas de domínio seguem em public, com RLS.
    if (scope.membroEmpresaIds.length === 1) {
      const empresaId = scope.membroEmpresaIds[0]!;
      const linhas = await tx.execute<{ schema_nome: string | null }>(
        sql`select schema_nome from organization where id = ${empresaId}`,
      );
      const schema = linhas.rows[0]?.schema_nome;
      if (schema && /^emp_[A-Za-z0-9_]+$/.test(schema)) {
        await tx.execute(sql`select set_config('search_path', ${`${schema}, public`}, true)`);
      }
    }
    return fn(tx);
  });
}
