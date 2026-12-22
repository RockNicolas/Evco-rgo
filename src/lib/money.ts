/**
 * Valores monetários trafegam sempre como centavos (inteiro seguro), nunca float.
 * Conversão para texto só na borda: formatBRL para exibir, parseBRL para ler.
 */
export type Centavos = number;

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function formatBRL(centavos: Centavos): string {
  if (!Number.isSafeInteger(centavos)) {
    throw new RangeError(`Centavos deve ser um inteiro seguro, recebido: ${centavos}`);
  }
  return brl.format(centavos / 100);
}

const brlCompacto = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", notation: "compact", minimumFractionDigits: 0, maximumFractionDigits: 1 });

/** Para eixos de gráfico: 123456789 (centavos) → "R$ 1,2 mi". Aceita não inteiros (o eixo pode interpolar). */
export function formatBRLCompact(centavos: number): string {
  return brlCompacto.format(centavos / 100);
}

const decimal = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const inteiro = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

/** Números grandes de painel: "R$ 24,00 mi", "R$ 642 mil", "R$ 812,40". O sinal vem antes do R$. */
export function formatBRLCurto(centavos: Centavos): string {
  const reais = Math.abs(centavos) / 100;
  const prefixo = `${centavos < 0 ? "-" : ""}R$\u00a0`;
  // Compara já arredondado: 999.600 é "R$ 1,00 mi", não "R$ 1.000 mil".
  if (Math.round(reais / 1000) >= 1000) return `${prefixo}${decimal.format(reais / 1_000_000)}\u00a0mi`;
  if (reais >= 1000) return `${prefixo}${inteiro.format(reais / 1000)}\u00a0mil`;
  return `${prefixo}${decimal.format(reais)}`;
}

/** Tabelas largas: reais inteiros, sem símbolo nem centavos ("14.900.000"). Zero é "0", nunca "-0". */
export function formatReais(centavos: Centavos): string {
  return inteiro.format(Math.round(centavos / 100) || 0);
}

/** Tabelas que comparam obras: em milhares de reais ("18.500" = R$ 18,5 milhões). */
export const formatMil = (centavos: Centavos): string => formatReais(centavos / 1000);

/** Sem símbolo, para campos de entrada: 123456 → "1.234,56". */
export function formatDecimalBR(centavos: Centavos): string {
  if (!Number.isSafeInteger(centavos)) {
    throw new RangeError(`Centavos deve ser um inteiro seguro, recebido: ${centavos}`);
  }
  return decimal.format(centavos / 100);
}

const BRL_PATTERN = /^(-?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/;

/**
 * Lê texto no formato pt-BR ("R$ 1.234,56", "1234,5", "-10"). O ponto só vale como
 * separador de milhar. Retorna null se o texto não for um valor válido.
 */
export function parseBRL(text: string): Centavos | null {
  const cleaned = text.replace(/R\$/gi, "").replace(/[\s ]/g, "");
  const match = BRL_PATTERN.exec(cleaned);
  if (!match) return null;

  const [, sign, integerPart, fraction = ""] = match;
  const reais = Number((integerPart ?? "").replaceAll(".", ""));
  const centavos = reais * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(centavos)) return null;
  return sign === "-" ? -centavos : centavos;
}
