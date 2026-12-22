import { type LinhaEtapa, comprometidoBps, passouDoOrcado } from "@/features/resultado/calculos";
import { partesDaBarra, textoDoComprometido } from "@/features/resultado/components/barra-do-orcado";
import { cn } from "@/lib/utils";
import { andaresDaObra } from "../calculos";

/** Quanto o excesso pode sair para fora da parede, em fração da largura do prédio. */
const MAXIMO_FORA = 0.16;

/**
 * Cada etapa do custo direto é um andar: ele se enche conforme o orçado dela é assumido e estoura a parede
 * quando passa. A fundação fica abaixo do chão, como na obra.
 */
export function Predio({ etapas }: { etapas: LinhaEtapa[] }) {
  const { andares, subsolo } = andaresDaObra(etapas);
  if (andares.length === 0) return <p className="py-6 text-sm text-muted-foreground">Sem etapas de custo direto para mostrar.</p>;
  return (
    <ol aria-label="Quanto de cada etapa já foi assumido, da primeira à última" className="flex flex-1 flex-col-reverse justify-start pt-2">
      {andares.map((a, i) => {
        const bps = comprometidoBps(a.soma);
        const p = partesDaBarra(a.soma);
        const largura = (v: number) => `${(v / a.soma.orcado) * 100}%`;
        const passou = passouDoOrcado(a.soma);
        const chao = subsolo > 0 && i === subsolo - 1;
        return (
          <li key={a.chave} className={cn("grid max-h-9 min-h-6 flex-1 grid-cols-[7.75rem_minmax(0,1fr)_2.75rem] items-stretch gap-x-4 sm:grid-cols-[9rem_minmax(0,1fr)_3.25rem] sm:gap-x-6", chao && "max-h-10 min-h-7 pt-1")}>
            <span className="self-center truncate text-right text-xs text-muted-foreground sm:text-sm" title={a.nome}>
              {a.nome}
            </span>
            <span aria-hidden className="relative flex" style={{ marginRight: `${MAXIMO_FORA * 80}%` }}>
              {chao && (
                <span className="absolute -inset-x-3 -top-1 sm:-inset-x-5 h-2 border-t-2 border-foreground bg-[repeating-linear-gradient(-55deg,var(--foreground)_0_1px,transparent_1px_5px)] [--fora:0.75rem] [clip-path:polygon(0_0,100%_0,100%_100%,calc(100%-var(--fora))_100%,calc(100%-var(--fora))_2px,var(--fora)_2px,var(--fora)_100%,0_100%)] sm:[--fora:1.25rem]" />
              )}
              <span className={cn("relative flex w-full gap-px border-x-2 border-t-2 border-foreground bg-a-comprometer py-px", i === 0 && "border-b-2")}>
                {a.soma.orcado > 0 && (
                  <>
                    {p.pago > 0 && <span className="bg-pago" style={{ width: largura(p.pago) }} />}
                    {p.comNota > 0 && <span className="bg-a-pagar" style={{ width: largura(p.comNota) }} />}
                    {p.previsao > 0 && <span className="bg-previsao" style={{ width: largura(p.previsao) }} />}
                    {p.pedidos > 0 && <span className="bg-pedidos" style={{ width: largura(p.pedidos) }} />}
                  </>
                )}
              </span>
              {passou && <span className="absolute inset-y-0.5 left-full ml-px bg-alerta" style={{ width: `${Math.min(MAXIMO_FORA, p.excesso / a.soma.orcado) * 100}%` }} />}
            </span>
            <span className={cn("self-center text-sm font-semibold tabular-nums", passou && "text-destructive")}>{bps === null ? <span className="font-normal text-muted-foreground">s/ orçado</span> : textoDoComprometido(bps)}</span>
          </li>
        );
      })}
    </ol>
  );
}
