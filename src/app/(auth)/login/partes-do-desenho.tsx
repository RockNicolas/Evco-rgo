import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * As obras da tela de entrada contam o que o EVCO acompanha: a obra inteira é o orçado, desenhada em linha, e o que
 * foi pago, está a pagar ou já foi pedido vira parede, com as cores de sempre. A máquina de cada obra traz a próxima
 * peça já pedida. São só ilustração: não mostram valores e ficam fora da leitura de tela.
 *
 * Medidas em unidades do desenho: o chão é y = 0 e a obra sobe para o negativo. Todas usam o mesmo quadro, para o
 * chão, o traço e as letras não mudarem de uma para outra.
 */
export function Quadro({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <svg
      aria-hidden
      viewBox="-14 -734 448 734"
      preserveAspectRatio="xMidYMax meet"
      fill="none"
      className={cn("overflow-visible [&_path]:[vector-effect:non-scaling-stroke]", className)}
    >
      {children}
    </svg>
  );
}

/** Parede, vão escuro e vidro de uma mesma cor. Vão juntas: a mistura só é calculada onde `--cor` existe. */
export const pintura = (cor: string) =>
  ({ "--cor": cor, "--vao": "color-mix(in srgb, var(--cor) 12%, var(--ceu))", "--vidro": "color-mix(in srgb, var(--cor) 38%, var(--ceu))" }) as CSSProperties;

/** Quantas peças da obra, na ordem em que ela anda, estão em cada situação. O resto do orçado fica só em linha. */
export type Andamento = { pagos: number; aPagar: number; pedidos: number };
export const comprometidos = (a: Andamento) => a.pagos + a.aPagar + a.pedidos;
export const corDaPeca = (i: number, a: Andamento) => (i < a.pagos ? "var(--pago)" : i < a.pagos + a.aPagar ? "var(--a-pagar)" : "var(--pedidos)");

/** A obra sobe quando entra em cena, uma peça por vez. Quem pede menos movimento já a encontra pronta. */
export const CHEGA = "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-300 motion-safe:ease-out motion-safe:fill-mode-backwards";
export const naVezDe = (peca: number, total: number): CSSProperties => ({ animationDelay: `${Math.round(200 + (peca / total) * 1550)}ms` });

/** Pontos de um zigue-zague entre os dois trilhos de uma treliça. */
export function trelica(de: number, ate: number, passo: number, a: number, b: number) {
  const n = Math.round(Math.abs(ate - de) / passo);
  return Array.from({ length: n + 1 }, (_, i) => ({ posicao: de + ((ate - de) / n) * i, trilho: i % 2 ? a : b }));
}

/** Linha de medida de pé, do chão até `topo`. `obra` é onde a linha de chamada encosta. */
export function CotaDePe({ x, topo, obra = -14, children }: { x: number; topo: number; obra?: number; children: ReactNode }) {
  return (
    <>
      <path d={`M${x} 0V${topo}M${x - 5} 5l10 -10M${x - 5} ${topo + 5}l10 -10`} className="stroke-foreground/70" />
      <path d={`M${x + 9} ${topo}H${obra}`} className="stroke-foreground/30" />
      <text transform={`translate(${x - 9} ${topo / 2}) rotate(-90)`} textAnchor="middle" className="fill-foreground text-[17px] font-medium">
        {children}
      </text>
    </>
  );
}

/** Linha de medida deitada, por cima da obra. `obra` é até onde descem as linhas de chamada. */
export function CotaDeitada({ y, de, ate, obra, children }: { y: number; de: number; ate: number; obra: number; children: ReactNode }) {
  return (
    <>
      <path d={`M${de} ${y}H${ate}M${de - 5} ${y + 5}l10 -10M${ate - 5} ${y + 5}l10 -10`} className="stroke-foreground/70" />
      <path d={`M${de} ${y + 9}V${obra}M${ate} ${y + 9}V${obra}`} className="stroke-foreground/30" />
      <text x={(de + ate) / 2} y={y - 9} textAnchor="middle" className="fill-foreground text-[17px] font-medium">
        {children}
      </text>
    </>
  );
}
