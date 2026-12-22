import { estaAtrasada } from "@/features/painel/calculos";
import { formatPct } from "@/lib/percent";
import { cn } from "@/lib/utils";
import type { EtapaNoPrazo } from "./calculos";

/** Uma linha por etapa: o contorno é o previsto e o cheio é o executado, na mesma escala de 0 a 100%. */
export function EtapasNoPrazo({ etapas }: { etapas: EtapaNoPrazo[] }) {
  return (
    <ul aria-label="Previsto e executado por etapa" className="grid gap-2">
      {etapas.map((e) => {
        const atrasada = e.executado !== null && estaAtrasada({ mes: "", executado: e.executado, previsto: e.previsto });
        const naoComecou = e.previsto === 0 && !e.executado;
        return (
          <li key={`${e.codigo}:${e.nome}`} className="grid items-center gap-x-4 gap-y-1 rounded-xl bg-chao/60 px-3 py-2 sm:grid-cols-[minmax(8rem,14rem)_1fr_8rem]">
            <span className="text-sm font-medium">{e.nome}</span>
            <span aria-hidden className="grid gap-1.5">
              <span className="h-2 rounded-full bg-muted">
                <span className="block h-full rounded-full border-2 border-entra" style={{ width: `${Math.min(100, e.previsto / 100)}%` }} />
              </span>
              <span className="h-2.5 rounded-full bg-muted">
                <span className="block h-full rounded-full bg-entra" style={{ width: `${Math.min(100, (e.executado ?? 0) / 100)}%` }} />
              </span>
            </span>
            <span className={cn("text-sm tabular-nums sm:text-right", atrasada && "font-semibold text-destructive", naoComecou && "text-muted-foreground")}>
              {naoComecou ? "Não começou" : e.executado === null ? `previsto ${formatPct(e.previsto, 0)}` : `${formatPct(e.executado, 0)} de ${formatPct(e.previsto, 0)}`}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
