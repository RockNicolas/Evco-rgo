import "server-only";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { slugDoHost } from "@/lib/dominio";
import { getDb } from "@/server/db/client";
import { obra, organization } from "@/server/db/schema";
import { getEnv } from "@/server/env";
import type { AppContext } from "./context";
import { restringirAEmpresa } from "./context";

export type EmpresaDoEndereco = { id: string; nome: string; slug: string; ativo: boolean };

/** Empresa do subdomínio deste pedido. Null no domínio do sistema. Empresa inexistente ou inativa: 404. */
export const empresaDoPedido = cache(async (): Promise<EmpresaDoEndereco | null> => {
  const slug = slugDoHost((await headers()).get("host"), getEnv().BETTER_AUTH_URL);
  if (!slug) return null;
  const [empresa] = await getDb()
    .select({ id: organization.id, nome: organization.name, slug: organization.slug, ativo: organization.ativo })
    .from(organization)
    .where(eq(organization.slug, slug))
    .limit(1);
  if (!empresa || empresa.ativo === false) notFound();
  return { id: empresa.id, nome: empresa.nome, slug: empresa.slug, ativo: true };
});

/** No subdomínio, só entra quem é daquela empresa (ou o administrador). O escopo fica só nela. */
export async function restringirAoEndereco(ctx: AppContext): Promise<AppContext> {
  const empresa = await empresaDoPedido();
  if (!empresa) return ctx;
  if (!ctx.isAdmin && !ctx.membroEmpresaIds.includes(empresa.id)) notFound();
  const obras = await getDb().select({ id: obra.id }).from(obra).where(eq(obra.empresaId, empresa.id));
  return restringirAEmpresa(
    ctx,
    empresa.id,
    obras.map((o) => o.id),
  );
}
