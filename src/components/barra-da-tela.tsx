import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { IconeDaTela } from "./layout/icone-da-tela";

/**
 * Faixa branca do alto da tela, de borda a borda: título, o que a tela responde, ações e filtros.
 * O conteúdo vem depois, em blocos sobre o fundo.
 */
export function BarraDaTela({ titulo, descricao, acoes, children, className }: { titulo?: ReactNode; descricao?: ReactNode; acoes?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn("-mx-[clamp(1rem,0.6rem+1vw,2.5rem)] -mt-[clamp(1rem,0.6rem+1vw,2.5rem)] grid gap-3 border-b bg-gradient-to-br from-background via-background to-accent px-[clamp(1rem,0.6rem+1vw,2.5rem)] pt-1 pb-4", className)}>
      {titulo && (
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="flex min-w-0 items-start gap-3">
            <IconeDaTela />
            <div className="grid gap-1">
              <h1 className="text-2xl leading-tight font-semibold tracking-tight md:text-3xl">{titulo}</h1>
              {descricao && <p className="max-w-4xl text-sm text-muted-foreground md:text-base">{descricao}</p>}
            </div>
          </div>
          {acoes && <div className="flex flex-wrap items-center gap-2">{acoes}</div>}
        </div>
      )}
      {children}
    </div>
  );
}
