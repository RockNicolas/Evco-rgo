import { cn } from "@/lib/utils";
import { CHEGA, comprometidos, corDaPeca, CotaDePe, naVezDe, pintura, Quadro } from "./partes-do-desenho";

/**
 * Reservatório elevado e a rede enterrada: o reservatório sobe anel por anel, e a escavadeira baixa na vala o próximo
 * tubo.
 */
const EIXO = 145;
const BASE = -12;
const FUSTE = { raio: 48, aneis: 10, altura: 32, paineis: 3 };
const TANQUE = { raio: 141, altura: 36, paineis: 8 };

/** Anéis de baixo para cima. O raio embaixo e em cima dá a forma: o fuste reto, a taça que abre e o tanque. */
const ANEIS = [
  ...Array.from({ length: FUSTE.aneis }, () => ({ de: FUSTE.raio, ate: FUSTE.raio, altura: FUSTE.altura, paineis: FUSTE.paineis })),
  { ...TANQUE, de: 48, ate: 79 },
  { ...TANQUE, de: 79, ate: 110 },
  { ...TANQUE, de: 110, ate: TANQUE.raio },
  ...Array.from({ length: 3 }, () => ({ ...TANQUE, de: TANQUE.raio, ate: TANQUE.raio })),
].map((anel, i, todos) => ({ ...anel, base: BASE - todos.slice(0, i).reduce((soma, a) => soma + a.altura, 0) }));
const topoDoAnel = (i: number) => ANEIS[i]!.base - ANEIS[i]!.altura;
const TOPO = topoDoAnel(ANEIS.length - 1);
const PE_DA_TACA = topoDoAnel(FUSTE.aneis - 1);
const PE_DO_TANQUE = topoDoAnel(FUSTE.aneis + 2);

/** Cada painel de cada anel é uma parte do orçado. Vistos de frente, ficam mais estreitos perto da borda do cilindro. */
const PAINEIS = ANEIS.flatMap(({ de, ate, base, altura, paineis }, anel) =>
  Array.from({ length: paineis }, (_, p) => {
    const lado = (n: number) => Math.sin((n / paineis - 0.5) * Math.PI);
    const x = (raio: number, n: number) => (EIXO + raio * lado(n)).toFixed(1);
    return {
      anel,
      contorno: `M${x(de, p)} ${base}L${x(ate, p)} ${base - altura}H${x(ate, p + 1)}L${x(de, p + 1)} ${base}z`,
      juntas: `M${x(ate, p)} ${base - altura}H${x(ate, p + 1)}L${x(de, p + 1)} ${base}`,
      // Um pouco mais claro na borda: é o que faz o cilindro parecer redondo.
      luz: Math.round(100 - 20 * Math.abs(lado(p + 0.5)) ** 3),
    };
  }),
);
const ANDAMENTO = { pagos: 38, aPagar: 16, pedidos: 13 };
const COMPROMETIDOS = comprometidos(ANDAMENTO);
const topoDe = (paineis: number) => topoDoAnel(PAINEIS[paineis - 1]!.anel);

const TUBO = 76;
const VALA = { de: 224, ate: 308 };
/** Do lado de cá a rede já está enterrada; do lado de lá, falta tudo. */
const ASSENTADOS = Array.from({ length: 16 }, (_, i) => VALA.de - TUBO * (i + 1));
const A_ASSENTAR = Array.from({ length: 20 }, (_, i) => VALA.ate + TUBO * i);

function Desenhos() {
  return (
    <defs>
      <g id="obra-tubo">
        <path d="M0 -10H67V10H0zM66 -13h10v26h-10z" fill="var(--cor)" />
        <path d="M0 -6h66v2H0zM66 -13h1.5v26h-1.5z" fill="var(--vao)" opacity={0.55} />
      </g>
      <path id="obra-tubo-linha" d="M0 -10H66V10H0M66 -13h10v26h-10z" />
    </defs>
  );
}

/** Porta, janelas e escada do fuste, por cima dos anéis já prontos. */
function Fuste() {
  const janelas = [1, 3, 5, 7, 9].map((anel) => topoDoAnel(anel) + 9);
  const degraus = Array.from({ length: 58 }, (_, i) => `M${EIXO + 29} ${BASE - 26 - i * 5}h9`).join("");
  return (
    <g className={CHEGA} style={{ ...pintura("var(--pago)"), ...naVezDe(FUSTE.aneis * FUSTE.paineis, COMPROMETIDOS) }}>
      <path d={janelas.map((y) => `M${EIXO - 6} ${y}h12v15h-12z`).join("") + `M${EIXO - 9} ${BASE}v-24h18v24z`} fill="var(--vao)" />
      <path d={janelas.map((y) => `M${EIXO - 6} ${y}h12v6h-12z`).join("")} fill="var(--vidro)" />
      <path d={`M${EIXO + 29} ${BASE - 20}V${PE_DA_TACA}M${EIXO + 38} ${BASE - 20}V${PE_DA_TACA}` + degraus} stroke="var(--vao)" opacity={0.6} />
    </g>
  );
}

/** Passarela em volta do pé do tanque. */
function Passarela() {
  const meia = TANQUE.raio + 9;
  const grades = Array.from({ length: 61 }, (_, i) => `M${EIXO - meia + i * 5} ${PE_DO_TANQUE}v-15`).join("");
  return (
    <g className={CHEGA} style={{ ...pintura("var(--a-pagar)"), ...naVezDe(ANDAMENTO.pagos + ANDAMENTO.aPagar, COMPROMETIDOS) }}>
      <path d={`M${EIXO - meia} ${PE_DO_TANQUE - 2}h${meia * 2}v5h${-meia * 2}zM${EIXO - meia} ${PE_DO_TANQUE - 17}h${meia * 2}v2h${-meia * 2}z`} fill="var(--cor)" />
      <path d={grades} stroke="var(--cor)" />
    </g>
  );
}

function Escavadeira() {
  return (
    <g className="fill-(--ceu) stroke-foreground/60" strokeLinejoin="round">
      {/* Lança, braço e caçamba */}
      <path d="M-10 -30L-50 -110Q-53 -117 -61 -119L-99 -131A6 6 0 0 0 -101 -143L-52 -137Q-42 -135 -37 -127L10 -36z" />
      <path d="M-95 -160L-86 -156L-93 -132L-111 -84L-119 -87L-107 -138z" />
      <path d="M-119 -88L-131 -72Q-130 -55 -110 -53L-99 -59L-105 -71L-109 -84z" />
      <path d="M-58 -138L-90 -157M-22 -40L-46 -103M-101 -130L-126 -78" />
      {/* Esteira, casa de máquinas e cabine */}
      <path d="M-34 -20H34a10 10 0 0 1 0 20H-34a10 10 0 0 1 0 -20z" />
      <path d="M-34 -15a5 5 0 1 0 .01 0M34 -15a5 5 0 1 0 .01 0M-17 -7a3 3 0 1 0 .01 0M0 -7a3 3 0 1 0 .01 0M17 -7a3 3 0 1 0 .01 0" />
      <path d="M-16 -20v-5H20v5" />
      <path d="M8 -25H52q7 0 7 -7V-50q0 -8 -8 -8H8zM28 -50h22M28 -44h22M28 -38h22" />
      <path d="M10 -25H-24V-40L-18 -68H10z" />
      <path d="M4 -62H-13L-18 -40H4z" />
    </g>
  );
}

export function ObraDeSaneamento({ className }: { className?: string }) {
  const beirada = TANQUE.raio + 6;
  return (
    <Quadro className={cn("max-sm:translate-x-[14%] max-sm:-translate-y-[11%]", className)}>
      <Desenhos />

      {/* O orçado: a obra inteira, em linha */}
      <g className="stroke-foreground/45">
        <path d={`M${EIXO - TANQUE.raio} ${PE_DO_TANQUE}V${TOPO}M${EIXO + TANQUE.raio} ${PE_DO_TANQUE}V${TOPO}`} strokeDasharray="5 4" />
        <path d={PAINEIS.map((p) => p.contorno).join("")} className="opacity-70" />
        <path d={`M${EIXO - beirada} ${TOPO}v-7h${beirada * 2}v7zM${EIXO - TANQUE.raio} ${TOPO - 7}Q${EIXO} ${TOPO - 67} ${EIXO + TANQUE.raio} ${TOPO - 7}`} />
        <path d={[70, 25].map((r) => `M${EIXO - r} ${TOPO - 7}Q${EIXO - r * 0.7} ${TOPO - 30} ${EIXO - 9} ${TOPO - 37}M${EIXO + r} ${TOPO - 7}Q${EIXO + r * 0.7} ${TOPO - 30} ${EIXO + 9} ${TOPO - 37}`).join("")} className="opacity-70" />
        <path d={`M${EIXO - 14} ${TOPO - 36}v-16h28v16M${EIXO - 20} ${TOPO - 52}h40M${EIXO} ${TOPO - 52}v-36`} />
      </g>

      <path d={`M${EIXO - 64} 0v${BASE}h128V0z`} style={pintura("var(--pago)")} fill="var(--cor)" />

      {/* O comprometido: pago, a pagar e pedidos */}
      {PAINEIS.slice(0, COMPROMETIDOS).map((p, i) => (
        <g key={p.contorno} style={pintura(corDaPeca(i, ANDAMENTO))}>
          <g className={cn(CHEGA, "motion-safe:slide-in-from-top-2")} style={naVezDe(i, COMPROMETIDOS)}>
            <path d={p.contorno} style={{ fill: `color-mix(in srgb, var(--cor) ${p.luz}%, var(--ceu))` }} />
            <path d={p.juntas} stroke="var(--vao)" opacity={0.55} />
          </g>
        </g>
      ))}
      <Fuste />
      <Passarela />

      {/* A rede passa por baixo do chão, e a vala corta a linha dele: só aparece onde o rodapé é alto. */}
      <g className="hidden lg:block">
        <path d={`M${VALA.de} -1V38H${VALA.ate}V-1z`} fill="var(--ceu)" />
        <path d={`M${VALA.de} 1V38H${VALA.ate}V1`} strokeWidth={2} className="stroke-foreground" />
        {ASSENTADOS.map((x, i) => (
          <use key={x} href="#obra-tubo" transform={`translate(${x} 22)`} style={pintura(i === 0 ? "var(--a-pagar)" : "var(--pago)")} />
        ))}
        <g className="stroke-foreground/45">
          {A_ASSENTAR.map((x) => (
            <use key={x} href="#obra-tubo-linha" transform={`translate(${x} 22)`} />
          ))}
        </g>
      </g>

      {/* No celular a placa cobre o pé da obra: a máquina sobraria em pedaços na beirada. */}
      <g className="max-sm:hidden">
        <g transform="translate(368 0) scale(.88)">
          <Escavadeira />
        </g>
        <path d="M266 -46V-41M243 -27L266 -41L289 -27" className="stroke-foreground/60" />
        <use href="#obra-tubo" transform="translate(228 -17)" style={pintura("var(--pedidos)")} />
      </g>

      {/* As cotas: o pago está dentro do comprometido, que está dentro do orçado */}
      <g className="hidden lg:block">
        <g className={CHEGA} style={naVezDe(ANDAMENTO.pagos, COMPROMETIDOS)}>
          <CotaDePe x={-34} topo={topoDe(ANDAMENTO.pagos)} obra={60}>
            Pago
          </CotaDePe>
        </g>
        <g className={CHEGA} style={naVezDe(COMPROMETIDOS, COMPROMETIDOS)}>
          <CotaDePe x={-68} topo={topoDe(COMPROMETIDOS)} obra={-2}>
            Comprometido
          </CotaDePe>
        </g>
        <CotaDePe x={-102} topo={TOPO} obra={-8}>
          Orçado
        </CotaDePe>
      </g>
    </Quadro>
  );
}
