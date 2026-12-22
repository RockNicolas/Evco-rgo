import { ChevronDown, ListChecks, RefreshCw, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { Bloco } from "@/components/painel/bloco";
import { Vazio } from "@/components/vazio";
import { quandoFoi } from "@/features/resultado/lido";
import type { SyncGatilho } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { agruparParecidas } from "../leitura";
import type { ExecucaoRow } from "../service";
import { SyncStatusBadge } from "./status-badge";

const GATILHO: Record<SyncGatilho, string> = {
  manual: "Manual",
  agendada: "Agendada",
  webhook: "Aviso do ERP",
  carga_historica: "Carga histórica",
};

const VISIVEIS = 5;
const RESUMO = "flex cursor-pointer list-none rounded-lg px-2 outline-none hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden";

function duracao(e: ExecucaoRow): string | null {
  if (!e.iniciadaEm || !e.finalizadaEm) return null;
  const s = Math.max(0, Math.round((new Date(e.finalizadaEm).getTime() - new Date(e.iniciadaEm).getTime()) / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}min ${s % 60}s`;
}

/** As últimas leituras do ERP. A mais nova já vem aberta; os avisos ficam a um clique. */
export function Sincronizacoes({ execucoes, acoes }: { execucoes: ExecucaoRow[]; acoes?: ReactNode }) {
  const agora = new Date();
  const anteriores = execucoes.slice(VISIVEIS);
  return (
    <Bloco titulo="Sincronizações" acoes={acoes}>
      {execucoes.length === 0 ? (
        <Vazio icone={RefreshCw}>Nenhuma sincronização executada ainda.</Vazio>
      ) : (
        <div className="-mx-2 -my-1 grid">
          {execucoes.slice(0, VISIVEIS).map((e, i) => (
            <Execucao key={e.id} e={e} agora={agora} aberta={i === 0} />
          ))}
          {anteriores.length > 0 && (
            <details className="group/mais">
              <summary className={cn(RESUMO, "items-center justify-between py-2.5 text-sm text-muted-foreground")}>
                Mais {anteriores.length} {anteriores.length === 1 ? "anterior" : "anteriores"}
                <ChevronDown aria-hidden className="size-4 transition-transform group-open/mais:rotate-180" />
              </summary>
              {anteriores.map((e) => (
                <Execucao key={e.id} e={e} agora={agora} />
              ))}
            </details>
          )}
        </div>
      )}
    </Bloco>
  );
}

function Execucao({ e, agora, aberta }: { e: ExecucaoRow; agora: Date; aberta?: boolean }) {
  const quando = quandoFoi(new Date(e.finalizadaEm ?? e.iniciadaEm ?? e.criadaEm), agora);
  const tempo = duracao(e);
  const avisos = e.log.filter((l) => l.nivel !== "info").map((l) => l.msg);
  const passos = e.log.filter((l) => l.nivel === "info").map((l) => l.msg);
  const contas = [
    ["Registros lidos no ERP", e.lidos.toLocaleString("pt-BR")],
    ["Novos ou alterados", e.gravados.toLocaleString("pt-BR")],
    ["Sem mudança ou de outras obras", e.ignorados.toLocaleString("pt-BR")],
    ["Consultas usadas", `${e.chamadasRest.toLocaleString("pt-BR")} REST e ${e.chamadasBulk.toLocaleString("pt-BR")} BULK`],
  ] as const;
  return (
    <details open={aberta} className="group/exec border-b border-linha py-1 last:border-b-0">
      <summary className={cn(RESUMO, "items-center gap-3 py-2")}>
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="inline-block font-medium first-letter:uppercase">{quando}</span>
            <SyncStatusBadge status={e.status} />
          </span>
          <span className="text-xs text-muted-foreground">
            {GATILHO[e.gatilho]}
            {tempo && `, durou ${tempo}`}
          </span>
        </span>
        <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground transition-transform group-open/exec:rotate-180" />
      </summary>
      <div className="grid gap-2 px-2 pt-1 pb-2">
        {e.iniciadaEm && (
          <dl className="grid gap-1.5 text-sm">
            {contas.map(([rotulo, valor]) => (
              <div key={rotulo} className="flex items-baseline justify-between gap-4">
                <dt className="text-muted-foreground">{rotulo}</dt>
                <dd className="text-right font-medium tabular-nums">{valor}</dd>
              </div>
            ))}
          </dl>
        )}
        {avisos.length > 0 && <Mensagens titulo={avisos.length === 1 ? "1 aviso" : `${avisos.length} avisos`} mensagens={avisos} alerta />}
        {passos.length > 0 && <Mensagens titulo="O que foi feito" mensagens={passos} />}
      </div>
    </details>
  );
}

function Mensagens({ titulo, mensagens, alerta }: { titulo: string; mensagens: string[]; alerta?: boolean }) {
  const Icone = alerta ? TriangleAlert : ListChecks;
  return (
    <details className="group/msg rounded-xl border border-linha">
      <summary className={cn(RESUMO, "items-center gap-2 px-3 py-2 text-sm font-medium")}>
        <Icone aria-hidden className={cn("size-4 shrink-0", alerta ? "text-amber-600" : "text-muted-foreground")} />
        <span className="flex-1">{titulo}</span>
        <ChevronDown aria-hidden className="size-4 text-muted-foreground transition-transform group-open/msg:rotate-180" />
      </summary>
      <ul className="grid gap-2.5 px-3 pt-1 pb-3 text-sm break-words">
        {agruparParecidas(mensagens).map(({ msg, parecidas }) => (
          <li key={msg} className={cn("border-l-2 pl-3", alerta ? "border-amber-500/50" : "border-linha text-muted-foreground")}>
            {msg}
            {parecidas.length > 0 && (
              <details>
                <summary className="w-fit cursor-pointer text-muted-foreground underline-offset-4 hover:underline">e mais {parecidas.length} {parecidas.length === 1 ? "parecida" : "parecidas"}</summary>
                <ul className="mt-1.5 grid gap-1.5 text-muted-foreground">
                  {parecidas.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </details>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}
