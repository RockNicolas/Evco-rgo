/**
 * Divide `total` (centavos) proporcionalmente aos `pesos`, SEM perder nem criar centavos:
 * método do maior resto. A soma do resultado é sempre exatamente `total`.
 */
export function ratear(total: number, pesos: number[]): number[] {
  if (pesos.length === 0) return [];
  const soma = pesos.reduce((a, b) => a + b, 0);
  const proporcoes = soma > 0 ? pesos.map((p) => p / soma) : pesos.map(() => 1 / pesos.length);

  const sinal = total < 0 ? -1 : 1;
  const absoluto = Math.abs(total);
  const exatos = proporcoes.map((p) => absoluto * p);
  const base = exatos.map(Math.floor);
  let resto = absoluto - base.reduce((a, b) => a + b, 0);

  const ordem = exatos.map((e, i) => ({ i, frac: e - Math.floor(e) })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const { i } of ordem) {
    if (resto <= 0) break;
    base[i]! += 1;
    resto -= 1;
  }
  return base.map((v) => v * sinal);
}
