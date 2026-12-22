import Link from "next/link";
import { comParams } from "@/lib/url";
import type { ObraNoPainel } from "../queries";
import { destinoDaAnalise } from "./analises";
import { Vazio } from "@/components/vazio";

const OBRAS_VISIVEIS = 3;
const ALERTAS_VISIVEIS = 3;
const LINK = "rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50";

const Lista = ({ obras }: { obras: ObraNoPainel[] }) => (
  <ul className="grid gap-2 text-sm">
    {obras.map(({ obra, alertas }) => (
      <li key={obra.id} className="rounded-xl border border-linha bg-chao/70 px-3 py-2.5">
        <Link href={comParams("/painel-da-obra", { obra: obra.id })} className={`${LINK} font-medium`}>
          {obra.nome}
        </Link>
        <ul className="mt-1.5 grid gap-1">
          {alertas.slice(0, ALERTAS_VISIVEIS).map((a) => (
            <li key={a.titulo} className="border-l-2 border-alerta/70 pl-2">
              <Link href={destinoDaAnalise(a, obra.id)} className={`${LINK} font-medium`}>
                {a.titulo}.
              </Link>{" "}
              <span className="text-muted-foreground">{a.detalhe}</span>
            </li>
          ))}
          {alertas.length > ALERTAS_VISIVEIS && (
            <li className="pl-2">
              <Link href={comParams("/painel-da-obra", { obra: obra.id })} className={`${LINK} text-muted-foreground`}>
                {alertas.length - ALERTAS_VISIVEIS === 1 ? "Mais 1 alerta" : `Mais ${alertas.length - ALERTAS_VISIVEIS} alertas`} no painel da obra
              </Link>
            </li>
          )}
        </ul>
      </li>
    ))}
  </ul>
);

/** As obras com problema, a que tem mais primeiro. Cada alerta leva à tela que explica o número. */
export function PrecisamDeAtencao({ obras }: { obras: ObraNoPainel[] }) {
  const comAlerta = obras.filter((o) => o.alertas.length > 0).sort((a, b) => b.alertas.length - a.alertas.length);
  if (comAlerta.length === 0) return <Vazio>Nenhuma obra com alerta hoje.</Vazio>;
  const resto = comAlerta.slice(OBRAS_VISIVEIS);
  return (
    <div className="grid gap-2">
      <Lista obras={comAlerta.slice(0, OBRAS_VISIVEIS)} />
      {resto.length > 0 && (
        <details className="text-sm">
          <summary className={`${LINK} w-fit cursor-pointer font-medium`}>{resto.length === 1 ? "Mais 1 obra com alerta" : `Mais ${resto.length} obras com alerta`}</summary>
          <div className="pt-3">
            <Lista obras={resto} />
          </div>
        </details>
      )}
    </div>
  );
}
