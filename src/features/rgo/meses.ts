import { type Mes, adicionarMeses, hojeEmSaoPaulo, mesDe, mesPorExtenso, mesesEntre, ultimoDiaDoMes } from "@/features/dashboards/periodo";
import { formatDateBR } from "@/lib/dates";

export type MesesDoRgo = {
  /** Os fechados e os abertos, em ordem. Vazio = a obra ainda não começou. */
  meses: Mes[];
  /** O próximo a fechar. null = nenhum mês que já terminou está aberto. */
  aFechar: Mes | null;
};

/** De quando a quando a obra tem números. */
export type Vida = {
  /** null = nem data de início nem lançamento. */
  inicio: Mes | null;
  /** O último mês com movimento da obra concluída. null = a obra segue, e todo mês tem RGO. */
  fim: Mes | null;
};

/**
 * Os meses se fecham em ordem e sem pular nenhum: cada RGO se compara com o anterior. O primeiro que se fecha é o
 * último que terminou, porque de antes disso o EVCO só sabe o que tem data (pagamentos e recebimentos).
 */
export function mesesDoRgo(fechados: readonly Mes[], { inicio, fim }: Vida, hoje: string): MesesDoRgo {
  const atual = mesDe(hoje);
  const ate = fim !== null && fim < atual ? fim : atual;
  const terminado = ate < atual ? ate : adicionarMeses(atual, -1);
  const comeco = inicio ?? atual;
  const ultimo = fechados.at(-1);
  const primeiroAberto = ultimo ? adicionarMeses(ultimo, 1) : comeco > terminado ? comeco : terminado;
  return { meses: [...fechados, ...mesesEntre(primeiroAberto, ate)], aFechar: primeiroAberto <= terminado ? primeiroAberto : null };
}

/** "novembro" perto de outro mês do mesmo ano; "novembro de 2025" quando o ano muda. */
export const mesPerto = (mes: Mes, de: Mes): string => (mes.slice(0, 4) === de.slice(0, 4) ? mesPorExtenso(mes).split(" ")[0]! : mesPorExtenso(mes));

/** O mês da URL; sem ele, o último fechado (do ano pedido) e, se nenhum foi fechado, o primeiro aberto. */
export function escolherMes(meses: readonly Mes[], fechados: readonly Mes[], pedido: { mes?: Mes; ano?: string }): Mes | null {
  if (pedido.mes && meses.includes(pedido.mes)) return pedido.mes;
  const doAno = meses.filter((m) => m.slice(0, 4) === pedido.ano);
  const lista = doAno.length > 0 ? doAno : meses;
  return lista.filter((m) => fechados.includes(m)).at(-1) ?? lista[0] ?? null;
}

/** O que ainda vale conferir antes de fechar: depois de fechado, o que chegar só entra no mês seguinte. */
export function conferirAntesDeFechar(e: { mes: Mes; ultimaMedicao: Mes | null; erpLidoEm: Date | null; sincronizando: boolean }): string[] {
  const nome = mesPorExtenso(e.mes);
  const avisos: string[] = [];
  if (e.sincronizando) avisos.push("Há uma sincronização em andamento. Espere ela terminar antes de fechar.");
  const lido = e.erpLidoEm && hojeEmSaoPaulo(e.erpLidoEm);
  if (lido && lido <= ultimoDiaDoMes(e.mes)) avisos.push(`O Sienge foi lido pela última vez em ${formatDateBR(lido)}, antes de ${nome} terminar. Sincronize antes de fechar.`);
  if (e.ultimaMedicao === null) avisos.push("A obra ainda não tem medição do que foi executado.");
  else if (e.ultimaMedicao < e.mes) avisos.push(`A medição de ${nome} ainda não chegou. O RGO vai mostrar a de ${mesPorExtenso(e.ultimaMedicao)}.`);
  return avisos;
}
