import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Bloco branco das telas: a pergunta ou o assunto, uma nota curta ao lado e o conteúdo. */
export function Bloco({ titulo, nota, acoes, children, className }: { titulo?: string; nota?: ReactNode; acoes?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("flex min-w-0 flex-col gap-3 rounded-2xl border border-linha bg-card px-4 py-3.5 text-card-foreground shadow-bloco", className)}>
      {titulo && (
        <div className="-mx-4 -mt-3.5 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 rounded-t-2xl border-b border-linha bg-gradient-to-r from-accent/70 to-transparent px-4 py-3">
          <h2 className="text-base leading-snug font-semibold before:mr-2 before:inline-block before:h-[0.9em] before:w-1 before:rounded-full before:bg-sidebar-primary before:align-[-0.05em]">
            {titulo}
            {nota && <span className="ml-2 font-sans text-sm font-normal text-muted-foreground">{nota}</span>}
          </h2>
          {acoes}
        </div>
      )}
      {children}
    </section>
  );
}

export type Numero = { rotulo: string; valor: string; detalhe?: ReactNode; alerta?: boolean };

/**
 * Os números do alto da tela, cada um no seu cartão. O último, que resume a tela, vem em azul e ouro.
 * Valor em reais nunca quebra no meio: a letra é a maior que cabe no cartão para o valor mais comprido, igual em todos.
 */
export function Numeros({ itens, rotulo }: { itens: Numero[]; rotulo: string }) {
  const letras = Math.max(...itens.map((n) => n.valor.length));
  return (
    <div className="@container">
      <dl aria-label={rotulo} className="grid grid-cols-2 gap-3 @2xl:grid-cols-4" style={{ "--letras": letras } as CSSProperties}>
        {itens.map((n, i) => {
          const resumo = i === itens.length - 1 && !n.alerta;
          return (
            <div
              key={n.rotulo}
              className={cn(
                "@container rounded-2xl border px-4 py-3.5 shadow-bloco transition hover:-translate-y-0.5",
                resumo ? "border-sidebar bg-gradient-to-br from-sidebar to-sidebar-accent text-white" : "border-linha bg-card",
                n.alerta && "border-destructive/30 bg-destructive/5",
              )}
            >
              <dt className={cn("text-sm md:text-base", resumo ? "text-white/80" : "text-muted-foreground")}>{n.rotulo}</dt>
              <dd>
                <span
                  className={cn(
                    "block font-heading text-[clamp(0.875rem,calc(100cqi/(var(--letras)*0.5)),1.5rem)] leading-tight font-semibold tabular-nums",
                    resumo && "text-sidebar-primary",
                    n.alerta && "text-destructive",
                  )}
                >
                  {n.valor}
                </span>
                {n.detalhe && <span className={cn("mt-0.5 block text-xs", resumo ? "text-white/70" : "text-muted-foreground")}>{n.detalhe}</span>}
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

/** A cor de cada coisa, igual em legendas, barras e colunas. */
export const FUNDO = {
  pago: "bg-pago",
  aPagar: "bg-a-pagar",
  previsao: "bg-previsao",
  pedidos: "bg-pedidos",
  aComprometer: "bg-a-comprometer",
  acima: "bg-alerta",
  entra: "bg-entra",
  fora: "bg-muted-foreground/45",
} as const;
export type Cor = keyof typeof FUNDO;

/** Quadradinho de cor que acompanha um texto: a cor nunca aparece sozinha. */
export const Marca = ({ cor, className }: { cor: Cor; className?: string }) => <span aria-hidden className={cn("inline-block size-3 shrink-0 rounded-[2px]", FUNDO[cor], cor === "aComprometer" && "ring-1 ring-border ring-inset", className)} />;

export function Legenda({ itens, className }: { itens: [Cor, string][]; className?: string }) {
  return (
    <ul className={cn("flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground", className)}>
      {itens.map(([cor, texto]) => (
        <li key={cor} className="flex items-center gap-1.5 whitespace-nowrap">
          <Marca cor={cor} />
          {texto}
        </li>
      ))}
    </ul>
  );
}
