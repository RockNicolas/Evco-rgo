"use client";

import { ArrowRight, Check, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { sincronizarAction, testarConexaoAction } from "../actions";
import { ObrasDialog, type ObraRgo } from "./obras-dialog";

/** Onde a integração está: conectar, escolher as obras, sincronizar. O primeiro que falta é um botão que faz o passo. */
export function Passos({
  integracaoId,
  erp,
  obrasRgo,
  conectado,
  temObras,
  sincronizou,
  naFila,
}: {
  integracaoId: string;
  erp: string;
  obrasRgo: ObraRgo[];
  conectado: boolean;
  temObras: boolean;
  sincronizou: boolean;
  /** Já há uma sincronização esperando ou rodando. */
  naFila: boolean;
}) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const passos = [
    { titulo: "Conectar ao ERP", detalhe: "Clique para testar a conexão", feito: conectado },
    { titulo: "Escolher as obras", detalhe: "Clique para ver a lista", feito: temObras },
    { titulo: "Trazer os dados", detalhe: naFila ? "Na fila: o worker precisa estar rodando" : "Clique para sincronizar", feito: sincronizou },
  ];
  const atual = passos.findIndex((p) => !p.feito);
  if (atual === -1) return null;

  async function fazer() {
    setOcupado(true);
    try {
      if (atual === 0) {
        const r = await testarConexaoAction(integracaoId);
        if (!r.ok) toast.error(r.error);
        else if (r.data.ok) toast.success(r.data.mensagem || "Conexão realizada com sucesso.");
        else toast.error(r.data.mensagem);
      } else {
        const r = await sincronizarAction(integracaoId, "incremental");
        if (!r.ok) toast.error(r.error);
        else toast.success("Sincronização enfileirada.");
      }
      router.refresh();
    } catch {
      toast.error("Não foi possível concluir a operação. Tente novamente.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <ol aria-label="Passos da integração" className="grid gap-3 sm:grid-cols-3">
      {passos.map((p, i) => {
        const clicavel = i === atual && !(i === 2 && naFila);
        const escolheObras = i === 1;
        const Caixa = clicavel ? "button" : "div";
        const caixa = (
          <Caixa
            {...(clicavel ? { type: "button" as const, onClick: escolheObras ? undefined : fazer, disabled: ocupado } : {})}
            className={cn(
              "flex items-center gap-3 rounded-xl border bg-card px-4 py-3 text-left shadow-bloco",
              i === atual && "border-sidebar-primary bg-accent",
              clicavel && "cursor-pointer transition hover:-translate-y-0.5 hover:shadow-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-wait",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "grid size-9 shrink-0 place-items-center rounded-full font-heading text-base font-semibold",
                p.feito ? "bg-emerald-600 text-white" : i === atual ? "bg-sidebar text-sidebar-primary" : "bg-muted text-muted-foreground",
              )}
            >
              {p.feito ? <Check className="size-5" /> : i + 1}
            </span>
            <span className="grid min-w-0">
              <span className="font-medium">{p.titulo}</span>
              <span className="text-xs text-muted-foreground">{p.feito ? "Feito" : p.detalhe}</span>
            </span>
            {clicavel && (ocupado ? <Loader2 aria-hidden className="ml-auto size-5 animate-spin" /> : <ArrowRight aria-hidden className="ml-auto size-5" />)}
          </Caixa>
        );
        return (
          <li key={p.titulo} aria-current={i === atual ? "step" : undefined} className="grid">
            {clicavel && escolheObras ? <ObrasDialog integracaoId={integracaoId} erp={erp} obrasRgo={obrasRgo} trigger={caixa} /> : caixa}
          </li>
        );
      })}
    </ol>
  );
}
