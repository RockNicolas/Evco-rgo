"use client";

import { History, Loader2, PlugZap, RefreshCw, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { excluirIntegracaoAction, sincronizarAction, testarConexaoAction } from "../actions";
import type { DetalheIntegracao } from "../service";

type Integracao = Pick<DetalheIntegracao, "id" | "nome" | "sincronizavel" | "status" | "totalObras">;

const semLeitura = (d: Integracao) => d.status === "pausada" || d.totalObras === 0;

/** Botões do alto da ficha, só do administrador. Os de configurar (editar, webhook) vêm da página. */
export function IntegracaoAcoes({ d, children }: { d: Integracao; children?: ReactNode }) {
  const router = useRouter();
  const [pendente, setPendente] = useState<"teste" | "sincronizar" | null>(null);

  async function executar(qual: "teste" | "sincronizar") {
    setPendente(qual);
    try {
      if (qual === "teste") {
        const r = await testarConexaoAction(d.id);
        if (!r.ok) toast.error(r.error);
        else if (r.data.ok) toast.success(r.data.mensagem || "Conexão realizada com sucesso.");
        else toast.error(r.data.mensagem);
      } else {
        const r = await sincronizarAction(d.id, "incremental");
        if (!r.ok) toast.error(r.error);
        else toast.success("Sincronização enfileirada.");
      }
      router.refresh();
    } catch {
      toast.error("Não foi possível concluir a operação. Tente novamente.");
    } finally {
      setPendente(null);
    }
  }

  return (
    <>
      {d.sincronizavel && (
        <Button onClick={() => executar("sincronizar")} disabled={pendente !== null || semLeitura(d)}>
          {pendente === "sincronizar" ? <Loader2 className="animate-spin" /> : <RefreshCw />}
          Sincronizar agora
        </Button>
      )}
      <Button variant="outline" onClick={() => executar("teste")} disabled={pendente !== null}>
        {pendente === "teste" ? <Loader2 className="animate-spin" /> : <PlugZap />}
        Testar conexão
      </Button>
      {children}
      <ConfirmDialog
        trigger={
          <Button variant="ghost" size="icon" aria-label={`Excluir ${d.nome}`}>
            <Trash2 />
          </Button>
        }
        title="Excluir integração?"
        description={`"${d.nome}" será excluída com os vínculos e o histórico de execuções. Se ela já gravou lançamentos, a exclusão é recusada para preservar o histórico.`}
        successMessage="Integração excluída."
        action={async () => {
          const r = await excluirIntegracaoAction(d.id);
          if (r.ok) router.push("/integracoes");
          return r;
        }}
      />
    </>
  );
}

/** Relê o histórico inteiro, e não só os meses que a sincronização de todo dia refaz. */
export function CargaHistorica({ d, meses }: { d: Integracao; meses: number }) {
  return (
    <ConfirmDialog
      trigger={
        <Button variant="outline" size="sm" disabled={semLeitura(d)}>
          <History />
          Carga histórica
        </Button>
      }
      title="Executar a carga histórica?"
      description={`Relê os últimos ${meses} meses do ERP. Pode levar vários minutos e respeita os limites de requisições do ERP; os dados já existentes são atualizados, não duplicados.`}
      confirmLabel="Executar"
      successMessage="Carga histórica enfileirada."
      action={() => sincronizarAction(d.id, "historica")}
    />
  );
}
