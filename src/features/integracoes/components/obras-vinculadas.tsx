import { Building2, ChevronRight, CircleAlert, CircleCheck } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Bloco } from "@/components/painel/bloco";
import { Vazio } from "@/components/vazio";
import { comParams } from "@/lib/url";
import { cn } from "@/lib/utils";
import type { ConfigIntegracao } from "../config";
import { type ObraVinculada, leituraDaObra, oQueVeio } from "../leitura";

/** As obras que vêm do ERP: o que já veio e de quando é. As incompletas ficam em cima, e a linha abre o painel da obra. */
export function ObrasVinculadas({ obras, config, vazio, acoes }: { obras: ObraVinculada[]; config: ConfigIntegracao; vazio: string; acoes?: ReactNode }) {
  const agora = new Date();
  const linhas = obras.map((o) => ({ ...o, leitura: leituraDaObra(o, config, agora), veio: oQueVeio(o) })).sort((a, b) => Number(b.leitura.pendente) - Number(a.leitura.pendente));
  return (
    <Bloco titulo="Obras vinculadas" nota={obras.length > 0 ? obras.length : undefined} acoes={acoes}>
      {linhas.length === 0 ? (
        <Vazio icone={Building2}>{vazio}</Vazio>
      ) : (
        <ul className={cn("@container -mx-2 -my-1 grid", linhas.length > 8 && "max-h-[max(32rem,80svh)] overflow-y-auto")}>
          {linhas.map(({ leitura, veio, ...o }) => (
            <li key={o.id} className="border-b border-linha py-1 last:border-b-0">
              <Link
                href={comParams("/painel-da-obra", { obra: o.id })}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 rounded-lg px-2 py-2 outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring @xl:grid-cols-[minmax(0,1fr)_minmax(0,15rem)_auto]"
              >
                <span className="grid gap-0.5">
                  <span className="leading-snug font-medium">{o.nome}</span>
                  <span className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                    <span>
                      Código {o.codigo}
                      {o.origens.join() !== o.codigo && `, no ERP ${o.origens.join(" e ")}`}
                    </span>
                    {veio && <span>{veio}</span>}
                  </span>
                </span>
                <span className="col-start-1 row-start-2 flex items-start gap-1.5 text-sm @xl:col-start-2 @xl:row-start-1">
                  {leitura.pendente ? <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-alerta" /> : <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-emerald-600" />}
                  <span className="grid">
                    <span className={cn(leitura.pendente && "font-medium text-destructive")}>{leitura.texto}</span>
                    {leitura.detalhe && <span className="text-xs text-muted-foreground">{leitura.detalhe}</span>}
                  </span>
                </span>
                <ChevronRight aria-hidden className="col-start-2 row-span-2 row-start-1 size-4 text-muted-foreground @xl:col-start-3 @xl:row-span-1" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Bloco>
  );
}
