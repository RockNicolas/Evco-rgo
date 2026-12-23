/** Slugs que não podem virar endereço de empresa: já são do sistema ou da rede. */
export const SLUGS_RESERVADOS = new Set([
  "www",
  "app",
  "admin",
  "api",
  "login",
  "mail",
  "ftp",
  "cdn",
  "static",
  "assets",
  "evco",
  "localhost",
]);

export const slugReservado = (slug: string) => SLUGS_RESERVADOS.has(slug);

const hostnameDe = (host: string) => host.trim().toLowerCase().replace(/\.$/, "").split(":")[0] ?? "";

/** Domínio do sistema, sem porta: `localhost`, `evco.com.br`. */
export function dominioDoSistema(baseUrl: string): string {
  return hostnameDe(new URL(baseUrl).host);
}

/**
 * Slug da empresa quando o pedido chega no endereço dela (`aurora.evco.com.br`).
 * No domínio do sistema, devolve null.
 */
export function slugDoHost(host: string | null | undefined, baseUrl: string): string | null {
  if (!host) return null;
  const hostname = hostnameDe(host);
  const dominio = dominioDoSistema(baseUrl);
  if (!hostname || hostname === dominio || hostname === `www.${dominio}`) return null;
  const sufixo = `.${dominio}`;
  if (!hostname.endsWith(sufixo)) return null;
  const slug = hostname.slice(0, -sufixo.length);
  if (!slug || slug.includes(".") || slugReservado(slug)) return null;
  return slug;
}

/** `http://localhost:3100` + `aurora` → `http://aurora.localhost:3100`. */
export function urlDaEmpresa(slug: string, baseUrl: string): string {
  const base = new URL(baseUrl);
  const dominio = dominioDoSistema(baseUrl);
  base.hostname = `${slug}.${dominio}`;
  base.pathname = "";
  base.search = "";
  base.hash = "";
  return base.origin;
}
