export type Params = Record<string, string | number | string[] | undefined | null>;

/** Monta "/rota?a=1&b=2" pulando o que está vazio, para a URL mostrar só o que foi escolhido. Lista repete o parâmetro. */
export function comParams(rota: string, params: Params): string {
  const q = new URLSearchParams();
  for (const [nome, valor] of Object.entries(params)) {
    for (const v of Array.isArray(valor) ? valor : [valor]) if (v !== undefined && v !== null && v !== "") q.append(nome, String(v));
  }
  const texto = q.toString();
  return texto ? `${rota}?${texto}` : rota;
}

type Bruto = Record<string, string | string[] | undefined>;

/** O Postgres recusa o caractere nulo em qualquer texto: uma URL com %00 viraria erro de servidor. */
const semNulo = (v: string) => v.replaceAll("\0", "");

/** `searchParams` do Next: de um parâmetro repetido vale o primeiro, menos nos que são `listas`. */
export function umValorPorParam(bruto: Bruto, listas: readonly string[] = []): Bruto {
  return Object.fromEntries(
    Object.entries(bruto).map(([nome, valor]) => {
      const valores = (Array.isArray(valor) ? valor : valor === undefined ? [] : [valor]).map(semNulo);
      return [nome, listas.includes(nome) ? valores : valores[0]];
    }),
  );
}

/** Os parâmetros de um Route Handler no formato do `searchParams` das páginas. */
export function paramsDaUrl(url: string): Bruto {
  const q = new URL(url).searchParams;
  return Object.fromEntries([...new Set(q.keys())].map((nome) => [nome, q.getAll(nome)]));
}
