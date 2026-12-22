import { mesDe, mesValido } from "@/features/dashboards/periodo";
import { dataIsoValida, formatDateBR } from "@/lib/dates";
import type { Params } from "@/lib/url";

/** O que se escolhe no alto das colunas da lista de contas: nomes, datas e ordem. Sem Zod: vai para o navegador. */
export type TelaDeContas = "a_pagar" | "pagas";

/** Fornecedor em branco, na lista de nomes e na URL. */
export const SEM_FORNECEDOR = "(não informado)";
export const nomeNaTela = (nome: string): string => (nome === SEM_FORNECEDOR ? "Não informado" : nome);

/** Colunas em que se escolhe por nome. Na URL o parâmetro se repete, um por nome. */
export const COLUNAS_COM_NOMES = ["fornecedor", "referente"] as const;
export type ColunaComNomes = (typeof COLUNAS_COM_NOMES)[number];
/** Quantos podem ser escolhidos de uma vez (cada um vai na URL) e quantos aparecem para escolher, dos que mais somam. */
export const MAX_NOMES = 100;
export const MAX_NOMES_NA_LISTA = 500;

/** Nome que pode ser escolhido e quanto ele soma na lista, em centavos. */
export type NomeDaColuna = { nome: string; valor: number };

export const COLUNAS_COM_ORDEM = ["data", ...COLUNAS_COM_NOMES, "valor"] as const;
export type ColunaComOrdem = (typeof COLUNAS_COM_ORDEM)[number];
/** Com "-" na frente, do maior para o menor (ou de Z a A). */
export type Ordem = ColunaComOrdem | `-${ColunaComOrdem}`;
export const ORDENS = COLUNAS_COM_ORDEM.flatMap((c): Ordem[] => [c, `-${c}`]);
export const ORDEM_PADRAO: Record<TelaDeContas, Ordem> = { a_pagar: "data", pagas: "-data" };

/** Datas de um período, com os dois dias incluídos. O lado que falta não limita. */
export type Intervalo = { de?: string; ate?: string };

/** "2026-09-01..2026-09-30"; um lado pode faltar. Datas trocadas são postas em ordem. */
export function lerIntervalo(texto: string): Intervalo | null {
  const partes = texto.split("..");
  if (partes.length !== 2 || !partes.every((d) => d === "" || (dataIsoValida(d) && mesValido(mesDe(d))))) return null;
  const [a, b] = partes as [string, string];
  const [de, ate] = a && b && a > b ? [b, a] : [a, b];
  return { ...(de ? { de } : {}), ...(ate ? { ate } : {}) };
}
export const intervaloNaUrl = ({ de = "", ate = "" }: Intervalo): string => `${de}..${ate}`;
export const semLimites = (i: Intervalo): boolean => !i.de && !i.ate;

/** Completa a frase "Pagamentos ...": "de 10/09/2026 a 20/09/2026", "a partir de 10/09/2026", "até 20/09/2026". */
export function intervaloEmTexto({ de, ate }: Intervalo): string {
  if (de && ate) return de === ate ? `de ${formatDateBR(de)}` : `de ${formatDateBR(de)} a ${formatDateBR(ate)}`;
  if (de) return `a partir de ${formatDateBR(de)}`;
  return ate ? `até ${formatDateBR(ate)}` : "de todos os meses";
}

/** "Cimento", "Cimento e Areia", "Cimento, Areia e mais 3". */
export function resumirNomes(lista: readonly string[], quantos = 2): string {
  const nomes = lista.map(nomeNaTela);
  if (nomes.length > quantos) return `${nomes.slice(0, quantos).join(", ")} e mais ${nomes.length - quantos}`;
  return nomes.length < 2 ? (nomes[0] ?? "") : `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`;
}

/**
 * Um filtro ligado no alto da lista, por extenso, e o que muda na URL para tirar só ele.
 * O que sai da URL vai como `null`: `undefined` some ao passar do servidor para o navegador, e o X não tiraria o filtro.
 */
export type FiltroDaLista = { campo: "data" | ColunaComNomes; coluna: string; escolha: string; sem: Params };
