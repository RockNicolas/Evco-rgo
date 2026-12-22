import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Faixa branca do alto da tela, de borda a borda: título, o que a tela responde, ações e filtros.
 * O conteúdo vem depois, em blocos sobre o fundo.
 */
export function BarraDaTela({ titulo, descricao, acoes, children, className }: { titulo?: ReactNode; descricao?: ReactNode; acoes?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn("-mx-4 -mt-4 grid gap-3 border-b bg-background px-4 pt-1 pb-4 md:-mx-6 md:-mt-6 md:px-6", className)}>
      {titulo && (
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="grid gap-1">
            <h1 className="text-2xl leading-tight font-semibold tracking-tight">{titulo}</h1>
            {descricao && <p className="max-w-3xl text-sm text-muted-foreground">{descricao}</p>}
          </div>
          {acoes && <div className="flex flex-wrap items-center gap-2">{acoes}</div>}
        </div>
      )}
      {children}
    </div>
  );
}
