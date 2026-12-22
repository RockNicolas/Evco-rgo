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
/** Acima disso as colunas espremem o nome; a lista em linha continua comparando as obras. */
const COLUNAS_ATE = 6;

type Obra = { id: string; codigo: string; nome: string; soma: Soma };

/**
 * Cada obra é uma caixa do tamanho do orçado dela, que se enche conforme o dinheiro é assumido. O que passa
 * da tampa é o que estourou. Sem orçado não há caixa: fica só o que já foi gasto.
 */
export function ColunasDoOrcado({ obras }: { obras: Obra[] }) {
  const maior = Math.max(1, ...obras.map((o) => Math.max(o.soma.orcado, comprometido(o.soma))));
  const altura = (v: number) => (v > 0 ? Math.max(1, (v / maior) * ALTURA) : 0);
  const emLinha = obras.length > COLUNAS_ATE;

  return (
    <div className="-mx-4 overflow-x-auto px-4">
      <ul aria-label="Quanto do orçado de cada obra já foi assumido" className={cn(emLinha ? "grid gap-1" : "flex min-w-fit items-stretch")}>
        {obras.map((obra) => (
          <ObraNoOrcado key={obra.id} obra={obra} altura={altura} emLinha={emLinha} />
        ))}
      </ul>
    </div>
  );
}

function ObraNoOrcado({ obra: { id, codigo, nome, soma }, altura, emLinha }: { obra: Obra; altura: (v: number) => number; emLinha: boolean }) {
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
  const rotulo = `${nome} (${codigo}): ${bps === null ? percentual : `${percentual} do orçado de ${formatBRL(soma.orcado)}`}`;
  const tom = cn(bps === null && "font-normal text-muted-foreground", passouDoOrcado(soma) && "text-destructive");

  return (
    <li className={emLinha ? undefined : "min-w-16 flex-1"}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Link
            href={comParams("/painel-da-obra", { obra: id })}
            aria-label={rotulo}
            className={cn(
              "rounded-lg outline-none hover:bg-accent/60 focus-visible:ring-3 focus-visible:ring-ring/50",
              emLinha ? "grid grid-cols-[minmax(7rem,13rem)_1fr_4.75rem] items-center gap-3 px-1.5 py-1.5" : "flex h-full flex-col items-center rounded-t-sm",
            )}
          >
            {emLinha ? (
              <>
                <span aria-hidden className="truncate text-sm" title={nome}>
                  {nome}
                </span>
                <span aria-hidden className="relative h-3 overflow-hidden rounded-full bg-a-comprometer">
                  <span className="absolute inset-y-0 left-0 flex" style={{ width: `${semOrcado ? (comprometido(soma) > 0 ? 100 : 0) : Math.min(100, (Math.max(0, comprometido(soma) - p.excesso) / Math.max(1, soma.orcado)) * 100)}%` }}>
                    {partes.map(([cor, valor]) => valor > 0 && <span key={cor} className={cn("h-full", cor)} style={{ flexGrow: valor, flexBasis: 0 }} />)}
                  </span>
                  {!semOrcado && p.excesso > 0 && <span className="absolute inset-y-0 right-0 w-1.5 bg-alerta" />}
                </span>
                <span aria-hidden className={cn("text-right text-sm font-semibold tabular-nums", tom)}>
                  {percentual}
                </span>
              </>
            ) : (
              <>
                <span aria-hidden className="flex w-full flex-col items-center justify-end border-b-2 border-foreground" style={{ height: ALTURA + 26 }}>
                  <span className={cn("mb-1 text-xs font-semibold whitespace-nowrap tabular-nums", tom)}>{percentual}</span>
                  {!semOrcado && p.excesso > 0 && <span className="w-[56%] max-w-14 bg-alerta" style={{ height: Math.max(3, altura(p.excesso)) }} />}
                  <span
                    className={cn("relative flex w-[56%] max-w-14 flex-col-reverse gap-px", !semOrcado && "border-x-2 border-foreground bg-a-comprometer")}
                    style={semOrcado ? undefined : { height: Math.max(MINIMO, altura(soma.orcado)) }}
                  >
                    {!semOrcado && <span className="absolute -inset-x-1.5 top-0 border-t-2 border-foreground" />}
                    {partes.map(([cor, valor]) => valor > 0 && <span key={cor} className={cn("w-full shrink-0", cor)} style={{ height: altura(valor) }} />)}
                  </span>
                </span>
                <span aria-hidden className="mt-1.5 line-clamp-3 px-0.5 text-center text-xs leading-tight text-muted-foreground" title={nome}>
                  {nome}
                </span>
              </>
            )}
          </Link>
        </TooltipTrigger>
        <TooltipContent>
          <Balao titulo={nome} linhas={linhas} />
        </TooltipContent>
      </Tooltip>
    </li>
  );
}
