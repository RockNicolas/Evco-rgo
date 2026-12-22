/** Para comparar o que se digita: sem acento e sem diferença entre maiúsculas e minúsculas. */
export const semAcento = (texto: string): string =>
  texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** Filtro de uma lista já no navegador: cada palavra digitada tem de aparecer no texto, em qualquer ordem. */
export function buscaPorPalavras(digitado: string): (texto: string) => boolean {
  const palavras = semAcento(digitado).split(/\s+/).filter(Boolean);
  return (texto) => {
    const alvo = semAcento(texto);
    return palavras.every((p) => alvo.includes(p));
  };
}
