import type { LucideIcon } from "lucide-react";
import { Inbox } from "lucide-react";
import type { ReactNode } from "react";

/** Lugar ainda sem nada: o desenho e a frase que diz o que falta. */
export function Vazio({ icone: Icone = Inbox, children }: { icone?: LucideIcon; children: ReactNode }) {
  return (
    <div className="grid justify-items-center gap-2 rounded-lg border border-dashed bg-chao/60 px-4 py-6 text-center whitespace-normal">
      <span aria-hidden className="grid size-11 place-items-center rounded-full bg-accent text-foreground">
        <Icone className="size-5" />
      </span>
      <p className="text-sm text-muted-foreground">{children}</p>
    </div>
  );
}
