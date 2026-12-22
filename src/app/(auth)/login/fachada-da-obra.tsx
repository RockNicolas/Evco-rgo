import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * O prédio da tela de entrada conta o que o EVCO acompanha: a obra inteira é o orçado, desenhada em linha, e o que
 * foi pago, está a pagar ou já foi pedido vira parede, do chão para cima, com as cores de sempre. É só ilustração:
 * não mostra valores e fica fora da leitura de tela.
 *
 * Medidas em unidades do desenho: o chão é y = 0 e o prédio sobe para o negativo.
 */
const ANDAR = 42;
const ANDARES = 12;
const TERREO = 48;
const LARGURA = 326;
const topoDoAndar = (andar: number) => -(TERREO + ANDAR * andar);
const TOPO = topoDoAndar(ANDARES);

const VAOS = [
  { x: 0, largura: 84, desenho: "varanda", espelhado: false },
  { x: 84, largura: 62, desenho: "janela", espelhado: false },
  { x: 146, largura: 34, desenho: "cobogo", espelhado: false },
  { x: 180, largura: 62, desenho: "janela", espelhado: false },
  { x: 242, largura: 84, desenho: "varanda", espelhado: true },
];

/** Cada vão de cada andar é uma parte do orçado, na ordem em que a obra anda: do chão para cima, da esquerda para a direita. */
const MODULOS = Array.from({ length: ANDARES }, (_, a) => topoDoAndar(a + 1)).flatMap((y) =>
  VAOS.map((vao) => ({ desenho: vao.desenho, lugar: vao.espelhado ? `translate(${vao.x + vao.largura} ${y}) scale(-1 1)` : `translate(${vao.x} ${y})` })),
);
const PAGOS = 29;
const A_PAGAR = 10;
const PEDIDOS = 9;
const COMPROMETIDOS = PAGOS + A_PAGAR + PEDIDOS;
const corDoModulo = (i: number) => (i < PAGOS ? "var(--pago)" : i < PAGOS + A_PAGAR ? "var(--a-pagar)" : "var(--pedidos)");
const topoDe = (modulos: number) => topoDoAndar(Math.ceil(modulos / VAOS.length));

/** Parede, vão escuro e vidro de uma mesma cor. Vão juntas: a mistura só é calculada onde `--cor` existe. */
const pintura = (cor: string) =>
  ({ "--cor": cor, "--vao": "color-mix(in srgb, var(--cor) 12%, var(--ceu))", "--vidro": "color-mix(in srgb, var(--cor) 38%, var(--ceu))" }) as CSSProperties;

/** A obra sobe uma vez, quando a tela abre. Quem pede menos movimento já a encontra pronta. */
const CHEGA = "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-300 motion-safe:ease-out motion-safe:fill-mode-backwards";
const naVezDe = (modulo: number): CSSProperties => ({ animationDelay: `${200 + modulo * 32}ms` });

/** Pontos de um zigue-zague entre os dois trilhos de uma treliça. */
function trelica(de: number, ate: number, passo: number, a: number, b: number) {
  const n = Math.round(Math.abs(ate - de) / passo);
  return Array.from({ length: n + 1 }, (_, i) => ({ posicao: de + ((ate - de) / n) * i, trilho: i % 2 ? a : b }));
}

function Desenhos() {
  const grades = Array.from({ length: 18 }, (_, i) => `M${i * 5 - 7} 26v16`).join("");
  const furos = [10, 18, 26, 34].flatMap((y) => [6, 14, 22].map((x) => `M${x} ${y}h6v5h-6z`)).join("");
  return (
    <defs>
      <g id="obra-varanda">
        <path d="M0 0h84v42H0z" fill="var(--vao)" />
        <path d="M18 10h24v32H18zM44 10h24v32H44z" fill="var(--vidro)" />
        <path d="M80 0h4v42h-4zM-8 0h92v4H-8zM-8 24h88v2H-8z" fill="var(--cor)" />
        <path d={grades} stroke="var(--cor)" />
      </g>
      <g id="obra-janela">
        <path d="M-.4 0h62.8v42H-.4z" fill="var(--cor)" />
        <path d="M0 4h62v1.5H0z" fill="var(--vao)" opacity={0.55} />
        <path d="M12 13h18v18H12zM32 13h18v18H32z" fill="var(--vao)" />
        <path d="M12 13h18v7H12z" fill="var(--vidro)" />
      </g>
      <g id="obra-cobogo">
        <path d="M-.4 0h34.8v42H-.4z" fill="var(--cor)" />
        <path d="M0 4h34v1.5H0z" fill="var(--vao)" opacity={0.55} />
        <path d={furos} fill="var(--vao)" />
      </g>
      <path id="obra-varanda-linha" d="M18 42V10h50v32M43 10v32M-8 25h88" />
      <path id="obra-janela-linha" d="M12 13h38v18H12zM31 13v18" />
      <path id="obra-cobogo-linha" d="M6 10h22v29H6zM6 20h22M6 30h22M13 10v29M21 10v29" />
    </defs>
  );
}

function Grua() {
  const lanca = TOPO - 124;
  const ponta = TOPO - 172;
  const carga = { x: 180, y: topoDe(COMPROMETIDOS) - 74 };
  const mastro = trelica(0, lanca, 16, 356, 372).map((p) => `${p.trilho} ${p.posicao}`);
  const braco = trelica(-4, 356, 15, lanca, lanca - 12).map((p) => `${p.posicao} ${p.trilho}`);
  return (
    <>
      <g className="stroke-foreground/60">
        <path d={`M356 0V${lanca - 14}M372 0V${lanca - 14}M${mastro.join("L")}`} />
        <path d={`M-14 ${lanca}H432M-14 ${lanca}l10 -12H372M${braco.join("L")}`} />
        <path d={`M356 ${lanca - 14}L364 ${ponta}L372 ${lanca - 14}M364 ${ponta}L120 ${lanca - 12}M364 ${ponta}L426 ${lanca}`} />
        <path d={`M400 ${lanca}h28v22h-28zM407 ${lanca}v22M414 ${lanca}v22M421 ${lanca}v22`} />
        <path d={`M${carga.x + 31} ${lanca}V${carga.y - 20}M${carga.x + 4} ${carga.y}l27 -20l27 20`} />
      </g>
      <use href="#obra-janela" transform={`translate(${carga.x} ${carga.y})`} style={pintura("var(--pedidos)")} />
    </>
  );
}

function Cota({ x, topo, children }: { x: number; topo: number; children: ReactNode }) {
  return (
    <>
      <path d={`M${x} 0V${topo}M${x - 5} 5l10 -10M${x - 5} ${topo + 5}l10 -10`} className="stroke-foreground/70" />
      <path d={`M${x + 9} ${topo}H-14`} className="stroke-foreground/30" />
      <text transform={`translate(${x - 9} ${topo / 2}) rotate(-90)`} textAnchor="middle" className="fill-foreground text-[17px] font-medium">
        {children}
      </text>
    </>
  );
}

export function FachadaDaObra({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox={`-14 ${TOPO - 182} 448 ${182 - TOPO}`}
      preserveAspectRatio="xMidYMax meet"
      fill="none"
      className={cn("overflow-visible [&_path]:[vector-effect:non-scaling-stroke]", className)}
    >
      <Desenhos />

      {/* O orçado: a obra inteira, em linha */}
      <g className="stroke-foreground/45">
        {Array.from({ length: ANDARES + 1 }, (_, andar) => (
          <path key={andar} d={`M-8 ${topoDoAndar(andar)}H${LARGURA + 8}`} />
        ))}
        <path d={`M0 ${-TERREO}V${TOPO - 14}H${LARGURA}V${-TERREO}M132 ${TOPO - 14}v-42h62v42M126 ${TOPO - 56}h74`} strokeDasharray="5 4" />
        <path d={[84, 146, 180, 242].map((x) => `M${x} ${-TERREO}V${TOPO}`).join("")} strokeDasharray="5 4" />
        {MODULOS.slice(COMPROMETIDOS).map((m) => (
          <use key={m.lugar} href={`#obra-${m.desenho}-linha`} transform={m.lugar} className="opacity-70" />
        ))}
      </g>

      {/* Térreo em pilotis */}
      <g style={pintura("var(--pago)")}>
        <path d="M112 -44h102v44H112z" fill="var(--vidro)" />
        <path d="M146 -44v44M163 -44v44M180 -44v44" stroke="var(--cor)" />
        <path d={`M-8 ${-TERREO}h${LARGURA + 16}v5H-8z`} fill="var(--cor)" />
        <path d={[4, 81, 239, 316].map((x) => `M${x} -44h6v44h-6z`).join("")} fill="var(--cor)" />
      </g>

      {/* O comprometido: pago, a pagar e pedidos. A posição fica no grupo de fora porque a animação usa o transform do de dentro. */}
      {MODULOS.slice(0, COMPROMETIDOS).map((m, i) => (
        <g key={m.lugar} transform={m.lugar} style={pintura(corDoModulo(i))}>
          <g className={cn(CHEGA, "motion-safe:slide-in-from-top-2")} style={naVezDe(i)}>
            <use href={`#obra-${m.desenho}`} />
          </g>
        </g>
      ))}

      <Grua />

      {/* As cotas: o pago está dentro do comprometido, que está dentro do orçado */}
      <g className="hidden lg:block">
        <g className={CHEGA} style={naVezDe(PAGOS)}>
          <Cota x={-34} topo={topoDe(PAGOS)}>
            Pago
          </Cota>
        </g>
        <g className={CHEGA} style={naVezDe(COMPROMETIDOS)}>
          <Cota x={-68} topo={topoDe(COMPROMETIDOS)}>
            Comprometido
          </Cota>
        </g>
        <Cota x={-102} topo={TOPO}>
          Orçado
        </Cota>
      </g>
    </svg>
  );
}
