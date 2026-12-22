import type { CustoNatureza } from "@/lib/domain";
import { CUSTO_NATUREZAS } from "@/lib/domain";

/** Somas de um pedaço do custo, em centavos. */
export type Soma = {
  orcado: number;
  pago: number;
  /** Em aberto: com nota e previsão. */
  aPagar: number;
  /** Parte de `aPagar` que ainda não tem nota. */
  previsao: number;
  /** Comprado e ainda não entregue nem medido, já sem o que está em `pago` ou `aPagar` (ver features/suprimentos/conta). */
  pedidos: number;
};

export const SOMA_ZERO: Soma = { orcado: 0, pago: 0, aPagar: 0, previsao: 0, pedidos: 0 };

/** Tudo o que a obra já assumiu: pago + a pagar + saldo de pedidos e contratos. */
export const comprometido = (s: Pick<Soma, "pago" | "aPagar" | "pedidos">): number => s.pago + s.aPagar + s.pedidos;

/** Quanto do orçado ainda não foi assumido (negativo = passou do orçado). */
export const saldo = (s: Soma): number => s.orcado - comprometido(s);

/** Comprometido sobre o orçado, em pontos-base. null = não há orçado para comparar. */
export const comprometidoBps = (s: Soma): number | null => (s.orcado > 0 ? Math.round((comprometido(s) / s.orcado) * 10_000) : null);

/** Passou do orçado o bastante para aparecer: abaixo de 100,05% a tela mostraria "100,0%" como estouro. */
export const passouDoOrcado = (s: Soma): boolean => (comprometidoBps(s) ?? 0) >= 10_005;

export const somar = (partes: readonly Soma[]): Soma =>
  partes.reduce<Soma>((t, p) => ({ orcado: t.orcado + p.orcado, pago: t.pago + p.pago, aPagar: t.aPagar + p.aPagar, previsao: t.previsao + p.previsao, pedidos: t.pedidos + p.pedidos }), SOMA_ZERO);

/** Várias obras contra o orçado delas. Quem não tem orçamento fica de fora: o gasto dela não passou de nada. */
export const somarComOrcado = (partes: readonly Soma[]): Soma => somar(partes.filter((p) => p.orcado > 0));

export type LinhaEtapa = Soma & {
  /** null = custo ou orçamento que não está em nenhuma etapa. */
  etapaId: string | null;
  codigo: string | null;
  nome: string;
  natureza: CustoNatureza;
};

/**
 * Custo previsto no fim da obra: em cada etapa vale o maior entre o orçado e o comprometido. O custo sem
 * etapa pertence a alguma delas, só não se sabe a qual: ele consome primeiro o que ainda não foi
 * comprometido e só o que passar disso aumenta a previsão.
 */
export function custoNoFim(etapas: readonly LinhaEtapa[]): number {
  let previsto = 0;
  let livre = 0;
  let semEtapa = 0;
  for (const e of etapas) {
    if (e.etapaId === null) {
      previsto += e.orcado;
      livre += e.orcado;
      semEtapa += comprometido(e);
      continue;
    }
    previsto += Math.max(e.orcado, comprometido(e));
    livre += Math.max(0, saldo(e));
  }
  return previsto + Math.max(0, semEtapa - livre);
}

const natural = new Intl.Collator("pt-BR", { numeric: true });

/** Ordem de leitura: pela posição na EDT; o que não tem posição vai para o fim, por nome. */
export function porCodigo(a: { codigo: string | null; nome: string }, b: { codigo: string | null; nome: string }): number {
  if ((a.codigo === null) !== (b.codigo === null)) return a.codigo === null ? 1 : -1;
  return natural.compare(a.codigo ?? "", b.codigo ?? "") || natural.compare(a.nome, b.nome);
}

export type GrupoNatureza = { natureza: CustoNatureza; soma: Soma; etapas: LinhaEtapa[] };

/** Custo direto, indireto e despesas, nessa ordem, com as etapas de cada um. Vazios somem. */
export function porNatureza(etapas: readonly LinhaEtapa[]): GrupoNatureza[] {
  return CUSTO_NATUREZAS.map((natureza) => {
    const dela = etapas.filter((e) => e.natureza === natureza).sort(porCodigo);
    return { natureza, soma: somar(dela), etapas: dela };
  }).filter((g) => g.etapas.length > 0);
}

/** Etapas que passaram do orçado, da maior para a menor. Custo sem etapa não conta: não tem orçado para comparar. */
export function acimaDoOrcado(etapas: readonly LinhaEtapa[]): (LinhaEtapa & { excesso: number })[] {
  return etapas
    .filter((e) => e.etapaId !== null && passouDoOrcado(e))
    .map((e) => ({ ...e, excesso: -saldo(e) }))
    .sort((a, b) => b.excesso - a.excesso);
}
