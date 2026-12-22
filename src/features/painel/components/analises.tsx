import Link from "next/link";
import { comParams } from "@/lib/url";
import { cn } from "@/lib/utils";
import type { Analise } from "../analises";

export const destinoDaAnalise = (a: Analise, obra: string): string =>
  ({
    orcamento: comParams("/orcamento", { obra }),
    avanco: `/obras/${obra}/avanco`,
    a_pagar: comParams("/contas-a-pagar", { obra, prazo: "vencidas" }),
    caixa: comParams("/contas-a-pagar", { obra, prazo: "todas" }),
    suprimentos: comParams("/suprimentos", { obra }),
  })[a.destino];

/** Análises prontas: cada uma leva à tela que explica o número. */
export function Analises({ analises, obraId }: { analises: Analise[]; obraId: string }) {
  if (analises.length === 0) return null;
  return (
    <div className="overflow-hidden rounded-2xl border border-linha bg-card shadow-bloco">
      <ul aria-label="Análises da obra" className="-mr-px -mb-px grid sm:grid-cols-2 xl:grid-cols-3">
        {analises.map((a) => (
          <li key={a.titulo} className="flex gap-2.5 border-r border-b border-linha px-4 py-3">
            <span aria-hidden className={cn("mt-1 size-3 shrink-0", a.tom === "alerta" ? "bg-alerta" : "rounded-full bg-entra")} />
            <div>
              <Link href={destinoDaAnalise(a, obraId)} className="rounded-sm text-sm font-semibold underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
                {a.tom === "alerta" && <span className="sr-only">Atenção: </span>}
                {a.titulo}
              </Link>
              <p className="text-sm text-muted-foreground">{a.detalhe}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
