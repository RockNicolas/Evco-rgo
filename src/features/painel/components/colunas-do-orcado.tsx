"use client";

import Link from "next/link";
import { Balao } from "@/components/painel/colunas";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { type Soma, comprometido, comprometidoBps, passouDoOrcado } from "@/features/resultado/calculos";
import { PARTE_DO_ORCADO, type ParteDoOrcado, partesDaBarra, textoDoComprometido } from "@/features/resultado/components/barra-do-orcado";
import { formatBRL } from "@/lib/money";
import { comParams } from "@/lib/url";
import { cn } from "@/lib/utils";

const ALTURA = 200;
/** Uma obra cem vezes menor que a maior ainda precisa aparecer. */
const MINIMO = 6;

type Obra = { id: string; codigo: string; nome: string; soma: Soma };

/**
 * Cada obra é uma caixa do tamanho do orçado dela, que se enche conforme o dinheiro é assumido. O que passa
 * da tampa é o que estourou. Sem orçado não há caixa: fica só o que já foi gasto.
 */
export function ColunasDoOrcado({ obras }: { obras: Obra[] }) {
  const maior = Math.max(1, ...obras.map((o) => Math.max(o.soma.orcado, comprometido(o.soma))));
  const altura = (v: number) => (v > 0 ? Math.max(1, (v / maior) * ALTURA) : 0);

  return (
    <div className="-mx-4 overflow-x-auto px-4">
      <ul aria-label="Quanto do orçado de cada obra já foi assumido" className="flex min-w-fit items-stretch">
        {obras.map(({ id, codigo, nome, soma }) => {
          const bps = comprometidoBps(soma);
          const p = partesDaBarra(soma);
          const semOrcado = soma.orcado <= 0;
          const linha = (cor: ParteDoOrcado, valor: number): [ParteDoOrcado, string, number][] => (valor === 0 ? [] : [[cor, PARTE_DO_ORCADO[cor], valor]]);
          const linhas: [ParteDoOrcado, string, number][] = [
            ...(soma.orcado === 0 ? [] : [["aComprometer", "Orçado", soma.orcado] as [ParteDoOrcado, string, number]]),
            ...linha("pago", soma.pago),
            ...linha("aPagar", soma.aPagar - soma.previsao),
            ...linha("previsao", soma.previsao),
            ...linha("pedidos", soma.pedidos),
            ...linha("acima", semOrcado ? 0 : p.excesso),
          ];
          const partes: [string, number][] = semOrcado
            ? [["bg-pago", soma.pago], ["bg-a-pagar", soma.aPagar - soma.previsao], ["bg-previsao", soma.previsao], ["bg-pedidos", soma.pedidos]]
            : [["bg-pago", p.pago], ["bg-a-pagar", p.comNota], ["bg-previsao", p.previsao], ["bg-pedidos", p.pedidos]];
          const percentual = bps === null ? (comprometido(soma) > 0 ? "s/ orçado" : "sem dados") : textoDoComprometido(bps);
          return (
            <li key={id} className="min-w-16 flex-1">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Link
                    href={comParams("/painel-da-obra", { obra: id })}
                    aria-label={`${nome} (${codigo}): ${bps === null ? percentual : `${percentual} do orçado de ${formatBRL(soma.orcado)}`}`}
                    className="flex h-full flex-col items-center rounded-t-sm outline-none hover:bg-accent/60 focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <span aria-hidden className="flex w-full flex-col items-center justify-end border-b-2 border-foreground" style={{ height: ALTURA + 26 }}>
                      <span className={cn("mb-1 text-xs font-semibold whitespace-nowrap tabular-nums", bps === null && "font-normal text-muted-foreground", passouDoOrcado(soma) && "text-destructive")}>{percentual}</span>
                      {!semOrcado && p.excesso > 0 && <span className="w-[56%] max-w-14 bg-alerta" style={{ height: Math.max(3, altura(p.excesso)) }} />}
                      <span
                        className={cn("relative flex w-[56%] max-w-14 flex-col-reverse gap-px", !semOrcado && "border-x-2 border-foreground bg-a-comprometer")}
                        style={semOrcado ? undefined : { height: Math.max(MINIMO, altura(soma.orcado)) }}
                      >
                        {/* A tampa passa dos dois lados: é a marca dos 100%. */}
                        {!semOrcado && <span className="absolute -inset-x-1.5 top-0 border-t-2 border-foreground" />}
                        {partes.map(([cor, valor]) => valor > 0 && <span key={cor} className={cn("w-full shrink-0", cor)} style={{ height: altura(valor) }} />)}
                      </span>
                    </span>
                    <span aria-hidden className="mt-1.5 line-clamp-3 px-0.5 text-center text-xs leading-tight text-muted-foreground" title={nome}>
                      {nome}
                    </span>
                  </Link>
                </TooltipTrigger>
                <TooltipContent>
                  <Balao titulo={nome} linhas={linhas} />
                </TooltipContent>
              </Tooltip>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
