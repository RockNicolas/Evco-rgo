import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { admin, organization } from "better-auth/plugins";
import { ac, orgRoles } from "@/features/auth/access";
import { getDb, type Database } from "@/server/db/client";
import * as schema from "@/server/db/schema";
import { getEnv } from "@/server/env";
import { slugDoHost } from "@/lib/dominio";

export function createAuth(db: Database) {
  const env = getEnv();
  const sistema = new URL(env.BETTER_AUTH_URL);
  const porta = sistema.port ? `:${sistema.port}` : "";
  const origemDasEmpresas = `${sistema.protocol}//*.${sistema.hostname}${porta}`;

  return betterAuth({
    appName: "EVCO",
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: async (request) => {
      const origem = request?.headers.get("origin");
      if (!origem) return [env.BETTER_AUTH_URL, origemDasEmpresas];
      try {
        const url = new URL(origem);
        return slugDoHost(url.host, env.BETTER_AUTH_URL) ? [origem] : [env.BETTER_AUTH_URL, origemDasEmpresas];
      } catch {
        return [env.BETTER_AUTH_URL, origemDasEmpresas];
      }
    },
    database: drizzleAdapter(db, { provider: "pg", schema }),
    emailAndPassword: {
      enabled: true,
      // Sem cadastro público: contas são criadas pelo Administrador.
      disableSignUp: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
      // Evita ir ao banco em toda troca de tela. O contexto (banido, empresa, obra) continua sendo lido a cada pedido.
      cookieCache: { enabled: true, maxAge: 60 },
    },
    // Quem sai de uma empresa pela API perderia o acesso sem o Administrador saber.
    disabledPaths: ["/organization/leave"],
    plugins: [
      admin({ defaultRole: "user", adminRoles: ["admin"] }),
      organization({
        ac,
        roles: orgRoles,
        creatorRole: "empresa",
        allowUserToCreateOrganization: false,
        schema: {
          organization: {
            additionalFields: {
              cnpj: { type: "string", required: false },
              razaoSocial: { type: "string", required: false },
              ativo: { type: "boolean", required: false, defaultValue: true },
              licencas: { type: "number", required: false, defaultValue: 10 },
            },
          },
        },
      }),
      // Precisa ser o último: grava os cookies de sessão quando usado em Server Actions.
      nextCookies(),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;

const globalForAuth = globalThis as unknown as { __rgoAuth?: Auth };

/** Instância única e preguiçosa (não exige env durante o `next build`). */
export function getAuth(): Auth {
  globalForAuth.__rgoAuth ??= createAuth(getDb());
  return globalForAuth.__rgoAuth;
}
