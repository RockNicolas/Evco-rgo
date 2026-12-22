import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { user } from "@/server/db/schema";

/** Há ao menos um administrador ativo. Sem isso, o sistema pede o login principal. */
export async function existeAdministrador(): Promise<boolean> {
  const [row] = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(user)
    .where(and(eq(user.role, "admin"), eq(user.banned, false)));
  return (row?.n ?? 0) > 0;
}
