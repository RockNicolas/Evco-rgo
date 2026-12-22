/** Monta "/rota?a=1&b=2" pulando o que está vazio, para a URL mostrar só o que foi escolhido. */
export function comParams(rota: string, params: Record<string, string | number | undefined | null>): string {
  const q = new URLSearchParams();
  for (const [nome, valor] of Object.entries(params)) if (valor !== undefined && valor !== null && valor !== "") q.set(nome, String(valor));
  const texto = q.toString();
  return texto ? `${rota}?${texto}` : rota;
}

/** `searchParams` do Next: de um parâmetro repetido, vale o primeiro. */
export function umValorPorParam(bruto: Record<string, string | string[] | undefined>): Record<string, string | undefined> {
  return Object.fromEntries(Object.entries(bruto).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
}
