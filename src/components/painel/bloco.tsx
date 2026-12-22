import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Bloco branco das telas: a pergunta ou o assunto, uma nota curta ao lado e o conteúdo. */
export function Bloco({ titulo, nota, acoes, children, className }: { titulo?: string; nota?: ReactNode; acoes?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("flex min-w-0 flex-col gap-3 rounded-md border bg-card px-4 py-3.5 text-card-foreground", className)}>
      {titulo && (
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 className="text-base leading-snug font-semibold">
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

/** Faixa de números do alto da tela, em um bloco só. */
export function Numeros({ itens, rotulo }: { itens: Numero[]; rotulo: string }) {
  return (
    <dl aria-label={rotulo} className="grid grid-cols-2 gap-px overflow-hidden rounded-md border bg-linha xl:grid-cols-4">
      {itens.map((n) => (
        <div key={n.rotulo} className="bg-card px-3 py-3 sm:px-4">
          <dt className="text-sm text-muted-foreground md:text-base">{n.rotulo}</dt>
          <dd>
            <span className={cn("block font-heading text-xl leading-tight font-semibold whitespace-nowrap tabular-nums sm:text-2xl xl:text-3xl", n.alerta && "text-destructive")}>{n.valor}</span>
            {n.detalhe && <span className="mt-0.5 block text-xs text-muted-foreground">{n.detalhe}</span>}
          </dd>
        </div>
      ))}
    </dl>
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
