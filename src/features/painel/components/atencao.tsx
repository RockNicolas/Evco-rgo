import Link from "next/link";
import { comParams } from "@/lib/url";
import type { ObraNoPainel } from "../queries";
import { destinoDaAnalise } from "./analises";

const OBRAS_VISIVEIS = 3;
const ALERTAS_VISIVEIS = 3;
const LINK = "rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50";

const Lista = ({ obras }: { obras: ObraNoPainel[] }) => (
  <ul className="grid text-sm">
    {obras.map(({ obra, alertas }) => (
      <li key={obra.id} className="flex gap-2.5 border-t border-linha py-2 first:border-t-0 first:pt-0">
        <span aria-hidden className="mt-1 size-3 shrink-0 bg-alerta" />
        <div className="min-w-0">
          <Link href={comParams("/painel-da-obra", { obra: obra.id })} className={`${LINK} text-muted-foreground`}>
            {obra.nome}
          </Link>
          <ul>
            {alertas.slice(0, ALERTAS_VISIVEIS).map((a) => (
              <li key={a.titulo}>
                <Link href={destinoDaAnalise(a, obra.id)} className={`${LINK} font-medium`}>
                  {a.titulo}.
                </Link>{" "}
                {a.detalhe}
              </li>
            ))}
            {alertas.length > ALERTAS_VISIVEIS && (
              <li>
                <Link href={comParams("/painel-da-obra", { obra: obra.id })} className={`${LINK} text-muted-foreground`}>
                  {alertas.length - ALERTAS_VISIVEIS === 1 ? "Mais 1 alerta" : `Mais ${alertas.length - ALERTAS_VISIVEIS} alertas`} no painel da obra
                </Link>
              </li>
            )}
          </ul>
        </div>
      </li>
    ))}
  </ul>
);

/** As obras com problema, a que tem mais primeiro. Cada alerta leva à tela que explica o número. */
export function PrecisamDeAtencao({ obras }: { obras: ObraNoPainel[] }) {
  const comAlerta = obras.filter((o) => o.alertas.length > 0).sort((a, b) => b.alertas.length - a.alertas.length);
  if (comAlerta.length === 0) return <p className="py-6 text-sm text-muted-foreground">Nenhuma obra com alerta hoje.</p>;
  const resto = comAlerta.slice(OBRAS_VISIVEIS);
  return (
    <div className="grid gap-2">
      <Lista obras={comAlerta.slice(0, OBRAS_VISIVEIS)} />
      {resto.length > 0 && (
        <details className="border-t border-linha pt-2 text-sm">
          <summary className={`${LINK} w-fit cursor-pointer font-medium`}>{resto.length === 1 ? "Mais 1 obra com alerta" : `Mais ${resto.length} obras com alerta`}</summary>
          <div className="pt-3">
            <Lista obras={resto} />
          </div>
        </details>
      )}
    </div>
  );
}
