import { Badge } from "@/components/ui/badge";
import type { IntegracaoStatus, SyncStatus } from "@/lib/domain";
import { cn } from "@/lib/utils";

const TEXTO_INTEGRACAO: Record<IntegracaoStatus, string> = {
  ativa: "Conectada",
  erro: "Com erro",
  pausada: "Pausada",
};

const BOM = "border-emerald-600/30 bg-emerald-50 text-emerald-800";
const RUIM = "border-destructive/30 bg-destructive/10 text-destructive";
const NEUTRO = "border-border bg-muted text-muted-foreground";

const COR_INTEGRACAO: Record<IntegracaoStatus, string> = { ativa: BOM, erro: RUIM, pausada: NEUTRO };

export function IntegracaoStatusBadge({ status }: { status: IntegracaoStatus }) {
  return (
    <Badge variant="outline" className={cn("h-6 gap-1.5 px-2.5", COR_INTEGRACAO[status])}>
      <span aria-hidden className="size-2 rounded-full bg-current" />
      {TEXTO_INTEGRACAO[status]}
    </Badge>
  );
}

const TEXTO_SYNC: Record<SyncStatus, string> = {
  enfileirada: "Na fila",
  executando: "Lendo agora",
  concluida: "Concluída",
  concluida_com_erros: "Concluída com problemas",
  falhou: "Falhou",
};

const COR_SYNC: Record<SyncStatus, string> = {
  enfileirada: NEUTRO,
  executando: NEUTRO,
  concluida: BOM,
  concluida_com_erros: "border-amber-600/30 bg-amber-50 text-amber-900",
  falhou: RUIM,
};

export function SyncStatusBadge({ status }: { status: SyncStatus }) {
  return (
    <Badge variant="outline" className={COR_SYNC[status]}>
      {TEXTO_SYNC[status]}
    </Badge>
  );
}
