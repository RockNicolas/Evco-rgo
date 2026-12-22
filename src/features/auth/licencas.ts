import { and, eq, inArray, sql } from "drizzle-orm";
import { ActionError } from "@/lib/action-result";
import { getDb } from "@/server/db/client";
import { member, organization, user } from "@/server/db/schema";

type Banco = Pick<ReturnType<typeof getDb>, "select">;

/**
 * Conta licenças nas tabelas de auth (member/user), que o papel rgo_app não alcança.
 * Por isso usa a conexão do dono, como o restante da gestão de usuários.
 */

/** Usuários ativos vinculados a cada empresa. */
export async function contarLicencasUsadas(empresaIds: string[], banco: Banco = getDb()): Promise<Map<string, number>> {
  const mapa = new Map<string, number>();
  if (empresaIds.length === 0) return mapa;

  const linhas = await banco
    .select({
      empresaId: member.organizationId,
      total: sql<number>`count(*)::int`,
    })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(and(inArray(member.organizationId, empresaIds), eq(user.banned, false)))
    .groupBy(member.organizationId);

  for (const id of empresaIds) mapa.set(id, 0);
  for (const l of linhas) mapa.set(l.empresaId, l.total);
  return mapa;
}

/**
 * Recusa vínculo novo (ou reativação) quando a empresa já usou todas as licenças.
 * Quem já era membro ativo daquela empresa não consome outra licença.
 */
export async function garantirLicencasDisponiveis(
  banco: Banco,
  opts: {
    userId: string | null;
    ativo: boolean;
    admin: boolean;
    vinculos: { empresaId: string }[];
  },
): Promise<void> {
  if (opts.admin || !opts.ativo || opts.vinculos.length === 0) return;

  const empresaIds = [...new Set(opts.vinculos.map((v) => v.empresaId))];
  const empresas = await banco
    .select({ id: organization.id, nome: organization.name, licencas: organization.licencas })
    .from(organization)
    .where(inArray(organization.id, empresaIds));
  const porId = new Map(empresas.map((e) => [e.id, e]));

  const jaMembro = new Set<string>();
  if (opts.userId) {
    const atuais = await banco
      .select({ empresaId: member.organizationId, banned: user.banned })
      .from(member)
      .innerJoin(user, eq(user.id, member.userId))
      .where(eq(member.userId, opts.userId));
    for (const m of atuais) {
      if (!m.banned) jaMembro.add(m.empresaId);
    }
  }

  const usadas = await contarLicencasUsadas(empresaIds, banco);
  for (const empresaId of empresaIds) {
    if (jaMembro.has(empresaId)) continue;
    const empresa = porId.get(empresaId);
    if (!empresa) throw new ActionError("Empresa inexistente.");
    const uso = usadas.get(empresaId) ?? 0;
    if (uso >= empresa.licencas) {
      throw new ActionError(
        `${empresa.nome} já usou as ${empresa.licencas} licença(s) de uso. Aumente o total de licenças da empresa ou desative outro usuário.`,
      );
    }
  }
}
