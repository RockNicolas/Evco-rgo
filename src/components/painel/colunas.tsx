"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatBRL, formatDecimalBR } from "@/lib/money";
import { cn } from "@/lib/utils";
import { type Cor, FUNDO, Marca } from "./bloco";

export type Coluna = {
  chave: string;
  /** Texto sob a coluna. */
  rotulo: string;
  /** Nome completo, para quem ouve a tela e para o balão. */
  nome?: string;
  partes: { cor: Cor; nome: string; valor: number }[];
  href?: string;
  ativa?: boolean;
  alerta?: boolean;
};

const semMoeda = (centavos: number) => formatDecimalBR(centavos);

/**
 * Colunas empilhadas com o total escrito em cima. Com `href`, cada coluna é um atalho para a lista dela.
 * `estreita` = em meia tela: as colunas se apertam e o texto delas quebra em duas linhas.
 */
export function Colunas({ colunas, rotulo, altura = 140, estreita }: { colunas: Coluna[]; rotulo: string; altura?: number; estreita?: boolean }) {
  const total = (c: Coluna) => c.partes.reduce((s, p) => s + p.valor, 0);
  const maior = Math.max(1, ...colunas.map((c) => c.partes.reduce((s, p) => s + Math.max(0, p.valor), 0)));

  return (
    <div className="-mx-4 overflow-x-auto px-4">
      <ul aria-label={rotulo} className={cn("flex min-w-fit", estreita ? "items-start" : "items-end")}>
        {colunas.map((c) => {
          const nome = c.nome ?? c.rotulo;
          const visiveis = c.partes.filter((p) => p.valor !== 0);
          const descricao = `${nome}: ${formatBRL(total(c))}${visiveis.length > 1 ? ` (${visiveis.map((p) => `${p.nome} ${formatBRL(p.valor)}`).join(", ")})` : ""}`;
          const conteudo = (
            <>
              <span className="flex w-full flex-col items-center justify-end" style={{ height: altura + 28 }}>
                <span aria-hidden className={cn("mb-0.5 text-[0.7rem] font-semibold whitespace-nowrap tabular-nums", c.alerta && total(c) > 0 && "text-destructive")}>
                  {total(c) === 0 ? "0,00" : semMoeda(total(c))}
                </span>
                <span aria-hidden className="flex w-[62%] max-w-16 flex-col-reverse gap-px [&>span:last-child]:rounded-t-lg">
                  {visiveis.map((p) => (
                    <span key={p.nome} className={cn("w-full", FUNDO[c.alerta ? "acima" : p.cor])} style={{ height: Math.max(p.valor > 0 ? 2 : 0, (p.valor / maior) * altura) }} />
                  ))}
                </span>
              </span>
              <span aria-hidden className={cn("w-full border-t-2 border-foreground/70 pt-1.5 text-center text-xs", !estreita && "whitespace-nowrap", c.ativa ? "font-semibold" : "text-muted-foreground")}>
                {c.rotulo}
              </span>
            </>
          );
          const classe = "flex w-full flex-col items-center rounded-t-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50";
          return (
            <li key={c.chave} className={cn("flex-1", estreita ? "min-w-20" : "min-w-24")}>
              <Tooltip>
                <TooltipTrigger asChild>
                  {c.href ? (
                    <Link href={c.href} scroll={false} aria-label={descricao} aria-current={c.ativa ? "true" : undefined} className={cn(classe, "hover:bg-accent/60", c.ativa && "bg-accent")}>
                      {conteudo}
                    </Link>
                  ) : (
                    <span tabIndex={0} role="img" aria-label={descricao} className={classe}>
                      {conteudo}
                    </span>
                  )}
                </TooltipTrigger>
                <TooltipContent>
                  <Balao titulo={nome} linhas={visiveis.map((p) => [c.alerta ? "acima" : p.cor, p.nome, p.valor])} />
                </TooltipContent>
              </Tooltip>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Conteúdo do balão: o nome da coluna e o valor exato de cada parte. */
export function Balao({ titulo, linhas }: { titulo: ReactNode; linhas: [Cor, string, number][] }) {
  return (
    <div className="grid gap-1 py-0.5">
      <strong className="font-semibold">{titulo}</strong>
      {linhas.length === 0 && <span>Sem valores</span>}
      {linhas.map(([cor, nome, valor]) => (
        <span key={nome} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5">
            <Marca cor={cor} className="ring-1 ring-background/60" />
            {nome}
          </span>
          <span className="tabular-nums">{formatBRL(valor)}</span>
        </span>
      ))}
    </div>
  );
}
