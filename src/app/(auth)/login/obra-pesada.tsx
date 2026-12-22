import { cn } from "@/lib/utils";
import { CHEGA, comprometidos, corDaPeca, CotaDeitada, naVezDe, pintura, Quadro, trelica } from "./partes-do-desenho";

/**
 * Viaduto em balanços sucessivos: o tabuleiro cresce para os dois lados do pilar, uma aduela de cada vez, e a treliça
 * da ponta iça a próxima.
 */
const EIXO = 155;
const PISTA = -460;
const MESA = 36;
const ADUELA = 29;
const POR_LADO = 7;
const PONTA = MESA + ADUELA * POR_LADO;

/** O tabuleiro é alto no pilar e fino na ponta do balanço. `d` é a distância até o eixo do pilar. */
const altura = (d: number) => (d <= MESA ? 88 : 34 + 54 * ((PONTA - d) / (PONTA - MESA)) ** 2);

/** Na ordem em que a obra anda: a mesa sobre o pilar e depois uma aduela de cada lado, a da esquerda primeiro. */
const ADUELAS = [
  { de: 0, ate: MESA, lado: 1, contorno: `M${EIXO - MESA} ${PISTA}h${MESA * 2}v88h${-MESA * 2}z`, juntas: `M${EIXO - MESA} ${PISTA + 9}h${MESA * 2}` },
  ...Array.from({ length: POR_LADO * 2 }, (_, i) => {
    const lado = i % 2 ? 1 : -1;
    const de = MESA + ADUELA * Math.floor(i / 2);
    const ate = de + ADUELA;
    const [x0, x1] = [EIXO + de * lado, EIXO + ate * lado];
    const pe = (d: number) => (PISTA + altura(d)).toFixed(1);
    return { de, ate, lado, contorno: `M${x0} ${PISTA}H${x1}V${pe(ate)}L${x0} ${pe(de)}z`, juntas: `M${x0} ${PISTA + 9}H${x1}M${x0} ${PISTA}V${pe(de)}` };
  }),
];
const ANDAMENTO = { pagos: 7, aPagar: 2, pedidos: 3 };
const COMPROMETIDOS = comprometidos(ANDAMENTO);
/** Até onde o tabuleiro chega de cada lado do pilar com tantas aduelas. */
const alcance = (aduelas: number, lado: number) => EIXO + lado * Math.max(...ADUELAS.slice(1, aduelas).filter((a) => a.lado === lado).map((a) => a.ate));

/** O pilar sobe em lances, do bloco no chão até a mesa. */
const LANCES = 12;
const LANCE = 346 / LANCES;
const PASSOS = LANCES + COMPROMETIDOS;

function Pilar() {
  return (
    <g style={pintura("var(--pago)")}>
      <path d={`M${EIXO - 70} 0v-26h140v26z`} fill="var(--cor)" />
      {Array.from({ length: LANCES }, (_, i) => (
        <g key={i} transform={`translate(${EIXO} ${-26 - LANCE * (i + 1)})`}>
          <g className={cn(CHEGA, "motion-safe:slide-in-from-top-2")} style={naVezDe(i, PASSOS)}>
            <path d={`M-13 0h26v${LANCE + 0.4}h-26z`} fill="var(--vidro)" />
            <path d={`M-36 0h23v${LANCE + 0.4}h-23zM13 0h23v${LANCE + 0.4}h-23z`} fill="var(--cor)" />
            <path d="M-36 0h23M13 0h23" stroke="var(--vao)" opacity={0.55} />
          </g>
        </g>
      ))}
    </g>
  );
}

/** Torre de escada, por onde se chega ao tabuleiro. */
function TorreDeEscada() {
  const [a, b, topo] = [EIXO - 98, EIXO - 82, PISTA + 66];
  const lances = trelica(0, topo, 16, a, b).map((p) => `${p.trilho} ${p.posicao}`);
  return <path d={`M${a} 0V${topo}H${b}V0M${lances.join("L")}`} className="stroke-foreground/60" />;
}

/** Treliça que corre sobre o tabuleiro e segura a aduela até ela ser colada na ponta. */
function Trelica({ x, lado, carga }: { x: number; lado: 1 | -1; carga?: number }) {
  return (
    <g transform={`translate(${x} ${PISTA}) scale(${lado} 1)`} className="stroke-foreground/60">
      <path d="M-62 -5H-6V-54zM-6 -5L26 -26L-6 -54M-6 -26H26M-34 -5V-29M-60 -5v5M-8 -5v5" />
      {carga !== undefined && <path d={`M14.5 -26V${carga - PISTA - 15}M3 ${carga - PISTA}l11.5 -15l11.5 15`} />}
    </g>
  );
}

function Carreta() {
  return (
    <g className="fill-(--ceu) stroke-foreground/60" strokeLinejoin="round">
      <path d="M-62 -16H40V-22H-62z" />
      <path d="M40 -10V-34H48V-44H64L72 -28V-10z" />
      <path d="M52 -40H62L67 -29H52z" />
      <path d="M-50 -14a7 7 0 1 0 .01 0M-33 -14a7 7 0 1 0 .01 0M-16 -14a7 7 0 1 0 .01 0M34 -14a7 7 0 1 0 .01 0M62 -14a7 7 0 1 0 .01 0" />
    </g>
  );
}

export function ObraPesada({ className }: { className?: string }) {
  const [esquerda, direita] = [alcance(COMPROMETIDOS, -1), alcance(COMPROMETIDOS, 1)];
  const carga = PISTA + 128;
  // O guarda-corpo vai de uma treliça à outra.
  const grades = trelica(esquerda + 66, direita - 66, 7, 0, 0).map((p) => `M${p.posicao.toFixed(1)} ${PISTA}v-12`).join("");
  return (
    <Quadro className={cn("max-lg:translate-x-[12%] max-sm:-translate-y-[26%]", className)}>
      {/* O orçado: a obra inteira, em linha, e a estrada que segue para os dois lados */}
      <g className="stroke-foreground/45">
        <path d={`M${EIXO - PONTA} ${PISTA}H${EIXO + PONTA}`} />
        <path d={ADUELAS.slice(COMPROMETIDOS).map((a) => a.contorno).join("")} strokeDasharray="5 4" />
        <path d={ADUELAS.slice(0, COMPROMETIDOS).map((a) => a.contorno).join("") + Array.from({ length: LANCES }, (_, i) => `M${EIXO - 36} ${-26 - LANCE * i}v${-LANCE}h72v${LANCE}`).join("")} className="opacity-70" />
        {[-1, 1].map((lado) => (
          <g key={lado} transform={`translate(${EIXO + PONTA * lado} 0) scale(${lado} 1)`} strokeDasharray="5 4">
            <path d={`M-12 0V${PISTA + 40}M12 0V${PISTA + 40}M-17 ${PISTA + 40}h34v-6h-34z`} className="max-sm:hidden" />
            <path d={`M0 ${PISTA}h1400M0 ${PISTA + 34}h1400` + [1, 2, 3, 4].map((n) => `M${n * PONTA - 12} 0V${PISTA + 34}M${n * PONTA + 12} 0V${PISTA + 34}`).join("")} className="hidden opacity-70 lg:block" />
          </g>
        ))}
      </g>

      <Pilar />
      <TorreDeEscada />

      {/* O comprometido: pago, a pagar e pedidos */}
      {ADUELAS.slice(0, COMPROMETIDOS).map((a, i) => (
        <g key={a.contorno} style={pintura(corDaPeca(i, ANDAMENTO))}>
          <g className={cn(CHEGA, "motion-safe:slide-in-from-top-2")} style={naVezDe(LANCES + i, PASSOS)}>
            <path d={a.contorno} fill="var(--cor)" />
            <path d={a.juntas} stroke="var(--vao)" opacity={0.55} />
          </g>
        </g>
      ))}

      <path d={grades + `M${esquerda + 66} ${PISTA - 12}H${direita - 66}`} className="stroke-foreground/60" />
      <Trelica x={esquerda} lado={-1} />
      <Trelica x={direita} lado={1} carga={carga} />
      <g transform={`translate(${direita} ${carga})`} style={pintura("var(--pedidos)")}>
        <path d={`M0 0h${ADUELA}v36L0 39z`} fill="var(--cor)" />
        <path d={`M0 9h${ADUELA}`} stroke="var(--vao)" opacity={0.55} />
      </g>
      {/* Como os pilares das pontas, sai no celular: lá a placa cobre o pé da obra. */}
      <g className="max-sm:hidden" transform={`translate(${EIXO + 151} 0) scale(-1 1)`}>
        <Carreta />
      </g>

      {/* As cotas: o pago está dentro do comprometido, que está dentro do orçado */}
      <g className="hidden lg:block">
        <g className={CHEGA} style={naVezDe(LANCES + ANDAMENTO.pagos, PASSOS)}>
          <CotaDeitada y={-550} de={alcance(ANDAMENTO.pagos, -1)} ate={alcance(ANDAMENTO.pagos, 1)} obra={PISTA - 18}>
            Pago
          </CotaDeitada>
        </g>
        <g className={CHEGA} style={naVezDe(PASSOS, PASSOS)}>
          <CotaDeitada y={-584} de={esquerda} ate={direita} obra={PISTA - 60}>
            Comprometido
          </CotaDeitada>
        </g>
        <CotaDeitada y={-618} de={EIXO - PONTA} ate={EIXO + PONTA} obra={PISTA - 6}>
          Orçado
        </CotaDeitada>
      </g>
    </Quadro>
  );
}
