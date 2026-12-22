import { formatDateBR } from "@/lib/dates";
import { formatBRL, formatDecimalBR } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { CaixaPrevisto } from "../calculos";

const ALTURA = 150;
const ROTULO = 28;
const semMoeda = (centavos: number) => (centavos === 0 ? "0,00" : formatDecimalBR(centavos)).replace("-", "−");

/** Saldo da obra hoje e em 30, 45, 60, 90 e 120 dias: acima da linha sobra, abaixo falta. */
export function ColunasDoCaixa({ caixa }: { caixa: CaixaPrevisto }) {
  const saldos = caixa.pontos.map((p) => p.saldo);
  const topo = Math.max(0, ...saldos);
  const fundo = Math.min(0, ...saldos);
  const escala = ALTURA / Math.max(1, topo - fundo);
  const acima = topo * escala + ROTULO;
  const abaixo = -fundo * escala + (fundo < 0 ? ROTULO : 0);
  return (
    // `relative`: sem ele, o texto só para leitor de tela escapa da rolagem e alarga a página inteira.
    <ul aria-label="Saldo previsto da obra" className="relative flex flex-1 items-end overflow-x-auto">
      {caixa.pontos.map((p) => {
        const altura = Math.max(p.saldo === 0 ? 0 : 2, Math.abs(p.saldo) * escala);
        const falta = p.saldo < 0;
        const quando = p.dias === 0 ? "hoje" : `${p.dias} dias`;
        return (
          <li key={p.dias} className="flex min-w-24 flex-1 flex-col items-center" title={`${quando === "hoje" ? "Hoje" : `Em ${quando} (${formatDateBR(p.data)})`}: ${formatBRL(p.saldo)}`}>
            <span className="sr-only">
              {quando}: {formatBRL(p.saldo)}
            </span>
            <span aria-hidden className="flex w-full flex-col items-center justify-end border-b-2 border-foreground/70" style={{ height: acima }}>
              {!falta && (
                <>
                  <span className="text-[0.65rem] font-semibold whitespace-nowrap tabular-nums sm:text-xs">{semMoeda(p.saldo)}</span>
                  <span className="w-[56%] max-w-12 bg-entra" style={{ height: altura }} />
                </>
              )}
            </span>
            <span aria-hidden className="flex w-full flex-col items-center" style={{ height: abaixo }}>
              {falta && (
                <>
                  <span className="w-[56%] max-w-12 bg-alerta" style={{ height: altura }} />
                  <span className="text-[0.65rem] font-semibold whitespace-nowrap text-destructive tabular-nums sm:text-xs">{semMoeda(p.saldo)}</span>
                </>
              )}
            </span>
            <span aria-hidden className={cn("pt-1.5 text-xs whitespace-nowrap text-muted-foreground", p.dias === 0 && "font-semibold text-foreground")}>
              {quando}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
