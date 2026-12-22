import Link from "next/link";
import { comParams } from "@/lib/url";
import { cn } from "@/lib/utils";
import type { RgoDoMes } from "../queries";
import { nomeDoMes } from "../textos";

/** Os meses do ano escolhido, em ordem: cada um abre o seu RGO. */
export function Meses({ rota, obra, mes, meses }: { rota: string; obra: string; mes: string; meses: RgoDoMes["meses"] }) {
  const ano = mes.slice(0, 4);
  return (
    <nav aria-label={`Meses de ${ano}`}>
      <ul className="grid grid-cols-3 gap-1 sm:grid-cols-4 lg:grid-cols-1">
        {meses
          .filter((m) => m.mes.startsWith(ano))
          .map((m) => (
            <li key={m.mes}>
              <Link
                href={comParams(rota, { obra, mes: m.mes })}
                scroll={false}
                aria-current={m.mes === mes ? "page" : undefined}
                className={cn(
                  "flex flex-col gap-x-2 rounded-md px-2.5 py-1.5 text-sm outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 lg:flex-row lg:items-baseline lg:justify-between",
                  m.mes === mes && "bg-primary text-primary-foreground hover:bg-primary",
                )}
              >
                {nomeDoMes(m.mes)}
                <span className={cn("text-xs", m.mes === mes ? "text-primary-foreground/80" : "text-muted-foreground")}>{m.fechado ? "fechado" : "aberto"}</span>
              </Link>
            </li>
          ))}
      </ul>
    </nav>
  );
}
