import { cn } from "@/lib/utils";
import type { CotaDiaria } from "../erp/contador";

const numero = new Intl.NumberFormat("pt-BR");

const APIS = [
  { api: "rest", nome: "REST", le: "Pedidos, contratos e medições" },
  { api: "bulk", nome: "BULK", le: "Contas, orçamento e avanço físico" },
] as const;

/** Quanto do limite diário do ERP já foi usado: uma barra para cada tipo de consulta. */
export function ConsultasDoDia({ cota, erp, admin }: { cota: Record<"rest" | "bulk", CotaDiaria>; erp: string; admin: boolean }) {
  return (
    <div className="grid gap-3.5 px-1 pb-1">
      <h3 className="text-sm font-semibold">
        Consultas de hoje
        <span className="ml-2 font-sans font-normal text-muted-foreground">quanto do limite diário do {erp} já foi usado</span>
      </h3>
      <ul className="grid grid-cols-[minmax(0,1fr)_max-content] gap-x-5 gap-y-4 sm:grid-cols-[max-content_minmax(0,1fr)_max-content]">
        {APIS.map(({ api, nome, le }) => {
          const { limite, usadasHoje } = cota[api];
          const acabou = limite !== null && usadasHoje >= limite;
          return (
            <li key={api} className="col-span-full grid grid-cols-subgrid items-center gap-y-1.5">
              <span className="grid">
                <span className="leading-tight font-semibold">{nome}</span>
                <span className="text-xs text-muted-foreground">{le}</span>
              </span>
              <span className={cn("text-right font-semibold tabular-nums sm:order-last", acabou && "text-destructive")}>
                {numero.format(usadasHoje)}
                {limite !== null && ` / ${numero.format(limite)}`}
              </span>
              {limite === null ? (
                <span className="col-span-full text-xs text-muted-foreground sm:col-span-1">O limite do pacote não foi informado{admin ? ": preencha em Editar para acompanhar aqui" : ""}.</span>
              ) : (
                <div
                  role="meter"
                  aria-label={`Consultas ${nome} usadas hoje`}
                  aria-valuemin={0}
                  aria-valuemax={limite}
                  aria-valuenow={Math.min(usadasHoje, limite)}
                  aria-valuetext={`${numero.format(usadasHoje)} de ${numero.format(limite)}`}
                  className="col-span-full h-2 overflow-hidden rounded-full bg-secondary sm:col-span-1"
                >
                  <div
                    className={cn("h-full rounded-full transition-[width] duration-700 motion-reduce:transition-none", acabou ? "bg-alerta" : "bg-emerald-600")}
                    style={{ width: usadasHoje === 0 ? 0 : `max(0.5rem, ${Math.min(100, (usadasHoje / limite) * 100)}%)` }}
                  />
                </div>
              )}
              {acabou && (
                <p className="col-span-full text-xs text-destructive sm:order-last sm:col-span-2 sm:col-start-2">Limite de hoje atingido. {le} só podem ser lidos de novo amanhã.</p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
