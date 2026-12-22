import type { Cor } from "@/components/painel/bloco";
import { formatPct } from "@/lib/percent";
import { cn } from "@/lib/utils";
import { type Soma, comprometido, comprometidoBps, passouDoOrcado } from "../calculos";

/** O orçado repartido: as mesmas cores e palavras na tabela do Orçamento e nas colunas do Painel geral. */
export const LEGENDA_DO_ORCADO: [Cor, string][] = [
  ["pago", "Pago"],
  ["aPagar", "A pagar com nota"],
  ["previsao", "Previsão, sem nota"],
  ["aComprometer", "A comprometer"],
  ["acima", "Acima do orçado"],
];

/** Fração da largura que vale 100% do orçado: o que sobra à direita mostra o excesso. */
const MARCA = 0.85;

/**
 * Reparte o comprometido dentro do orçado, na ordem em que o dinheiro anda (pago, com nota, sem nota), e
 * separa o que passou. Valores negativos (estornos maiores que os custos) não têm comprimento.
 */
export function partesDaBarra(s: Soma): { pago: number; comNota: number; previsao: number; excesso: number } {
  let cabe = Math.max(0, s.orcado);
  const encaixar = (v: number) => {
    const parte = Math.min(Math.max(0, v), cabe);
    cabe -= parte;
    return parte;
  };
  const pago = encaixar(s.pago);
  const comNota = encaixar(s.aPagar - s.previsao);
  const previsao = encaixar(s.previsao);
  return { pago, comNota, previsao, excesso: Math.max(0, comprometido(s) - Math.max(0, s.orcado)) };
}

/** Percentual sem casas; logo acima de 100% ganha uma, para "100%" nunca aparecer como estouro. */
export const textoDoComprometido = (bps: number): string => formatPct(bps, bps >= 10_005 && bps < 10_050 ? 1 : 0);

/** Comprometido sobre o orçado, com a marca dos 100% e o percentual escrito ao lado. */
export function BarraDoOrcado({ soma, className }: { soma: Soma; className?: string }) {
  const bps = comprometidoBps(soma);
  if (bps === null) return comprometido(soma) > 0 ? <span className="text-xs text-destructive">Fora do orçamento</span> : null;
  const p = partesDaBarra(soma);
  const largura = (v: number) => `${(v / soma.orcado) * MARCA * 100}%`;
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div aria-hidden className="relative h-3 min-w-24 flex-1">
        <div className="absolute inset-y-0 left-0 bg-a-comprometer" style={{ width: `${MARCA * 100}%` }} />
        <div className="absolute inset-0 flex gap-px overflow-hidden">
          {p.pago > 0 && <div className="shrink-0 bg-pago" style={{ width: largura(p.pago) }} />}
          {p.comNota > 0 && <div className="shrink-0 bg-a-pagar" style={{ width: largura(p.comNota) }} />}
          {p.previsao > 0 && <div className="shrink-0 bg-previsao" style={{ width: largura(p.previsao) }} />}
          {p.excesso > 0 && <div className="shrink-0 bg-alerta" style={{ width: largura(p.excesso) }} />}
        </div>
        <div className="absolute -inset-y-0.5 w-0.5 bg-foreground/70" style={{ left: `${MARCA * 100}%` }} />
      </div>
      <span className={cn("w-12 text-right tabular-nums", passouDoOrcado(soma) && "font-semibold text-destructive")}>{textoDoComprometido(bps)}</span>
    </div>
  );
}
