"use server";

import { fail, failFromZod, ok, type ActionResult } from "@/lib/action-result";
import { upsertUsuarioCredencial } from "@/server/auth-users";
import { existeAdministrador } from "./primeiro-admin";
import { primeiroAdminSchema } from "./primeiro-admin-schema";

/** Cria o administrador principal. Só funciona enquanto ainda não houver nenhum. */
export async function criarPrimeiroAdminAction(input: unknown): Promise<ActionResult> {
  if (await existeAdministrador()) {
    return fail("O administrador principal já foi criado. Entre com seu e-mail e senha.");
  }

  const parsed = primeiroAdminSchema.safeParse(input);
  if (!parsed.success) return failFromZod(parsed.error);

  if (await existeAdministrador()) {
    return fail("O administrador principal já foi criado. Entre com seu e-mail e senha.");
  }

  try {
    await upsertUsuarioCredencial({
      email: parsed.data.email,
      name: parsed.data.nome,
      password: parsed.data.senha,
      role: "admin",
    });
    return ok();
  } catch (error) {
    console.error("[primeiro-admin] falha ao criar:", error instanceof Error ? error.message : error);
    return fail("Não foi possível criar o administrador. Tente novamente.");
  }
}
