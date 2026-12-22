import Link from "next/link";
import type { ReactNode } from "react";
import { Bloco } from "@/components/painel/bloco";
import { cn } from "@/lib/utils";

/** Um quadrante: a pergunta, o número que responde, a frase que explica e a figura. */
export function Quadrante({ pergunta, numero, alerta, frase, children, link }: { pergunta: string; numero: string; alerta?: boolean; frase: ReactNode; children: ReactNode; link: { href: string; texto: string } }) {
  return (
    <Bloco
      titulo={pergunta}
      acoes={
        <Link href={link.href} className="rounded-sm text-sm text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
          {link.texto}
        </Link>
      }
    >
      <div className="flex items-center gap-3">
        <strong className={cn("font-heading text-2xl leading-none font-semibold break-words tabular-nums sm:text-3xl", alerta && "text-destructive")}>{numero}</strong>
        <p className="text-sm text-muted-foreground">{frase}</p>
      </div>
      {children}
    </Bloco>
  );
}
