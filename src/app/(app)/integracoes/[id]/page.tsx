import { ChevronLeft, ListPlus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { can } from "@/features/auth/policies";
import { requireContext } from "@/features/auth/session";
import { listarEmpresas } from "@/features/empresas/service";
import { AtualizaSozinha } from "@/features/integracoes/components/atualiza-sozinha";
import { CargaHistorica, IntegracaoAcoes } from "@/features/integracoes/components/integracao-acoes";
import { IntegracaoFormDialog } from "@/features/integracoes/components/integracao-form-dialog";
import { ObrasDialog } from "@/features/integracoes/components/obras-dialog";
import { ObrasVinculadas } from "@/features/integracoes/components/obras-vinculadas";
import { Passos } from "@/features/integracoes/components/passos";
import { Sincronizacoes } from "@/features/integracoes/components/sincronizacoes";
import { Situacao } from "@/features/integracoes/components/situacao";
import { WebhookDialog } from "@/features/integracoes/components/webhook-dialog";
import { emAndamento } from "@/features/integracoes/leitura";
import { listarIntegracoes, obterIntegracao } from "@/features/integracoes/service";
import { listarObras } from "@/features/obras/service";
import { ERP_LABEL } from "@/lib/domain";
import { cn } from "@/lib/utils";

export const metadata = { title: "Integração — EVCO" };

export default async function IntegracaoPage({ params }: PageProps<"/integracoes/[id]">) {
  const { id } = await params;
  const ctx = await requireContext();
  if (!can(ctx, "ver", "integracao")) notFound();
  const d = await obterIntegracao(ctx, id);
  if (!d) notFound();
  const admin = ctx.isAdmin;
  const [empresas, obras, visiveis] = await Promise.all([admin ? listarEmpresas(ctx) : [], admin ? listarObras(ctx) : [], admin ? [] : listarIntegracoes(ctx)]);

  const erp = ERP_LABEL[d.erp];
  const andamento = emAndamento(d.execucoes);
  const vinculo = { integracaoId: d.id, erp, obrasRgo: obras.filter((o) => o.empresaId === d.empresaId).map((o) => ({ id: o.id, codigo: o.codigo, nome: o.nome })) };
  const podeEscolher = admin && d.sincronizavel && d.status !== "pausada";
  // O cliente contratado não recebe o histórico: as mensagens citam obras que não são dele.
  const comHistorico = admin || ctx.empresaIds.includes(d.empresaId);

  return (
    <>
      {andamento && <AtualizaSozinha />}
      <PageHeader
        title={admin ? d.nome : `Integração com o ${erp}`}
        description={
          admin || visiveis.length > 1 ? (
            <span className="flex flex-wrap items-center gap-x-4">
              <Link href="/integracoes" className="flex items-center gap-1 hover:text-foreground">
                <ChevronLeft aria-hidden className="size-4" />
                Integrações
              </Link>
              <span>{d.empresaNome}</span>
            </span>
          ) : (
            `O que já veio do ${erp}, de quando são os dados e quanto do limite de hoje foi usado.`
          )
        }
        actions={
          admin && (
            <IntegracaoAcoes d={d}>
              <IntegracaoFormDialog integracao={d} usuarioAtual={d.usuarioAtual} empresas={empresas.filter((e) => e.ativo || e.id === d.empresaId).map((e) => ({ id: e.id, nome: e.nome }))} />
              <WebhookDialog integracaoId={d.id} url={d.urlWebhook} ativo={d.webhookAtivo} eventos={d.config.eventosWebhook} podeRegistrar={d.erp === "sienge"} />
            </IntegracaoAcoes>
          )
        }
      />

      <Situacao d={d} admin={admin} andamento={andamento} />

      {admin && d.sincronizavel && (
        <Passos {...vinculo} conectado={d.status === "ativa"} temObras={d.totalObras > 0} sincronizou={d.ultimaSyncEm !== null} naFila={andamento !== null} />
      )}

      <div className={cn("grid items-start gap-4", comHistorico && "xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]")}>
        <ObrasVinculadas
          obras={d.obras}
          config={d.config}
          vazio={
            podeEscolher
              ? `Escolha no botão acima as obras do ${erp} que esta empresa contratou.`
              : admin
                ? `Teste a conexão para ver as obras do ${erp} e escolher as contratadas.`
                : ctx.perfil === "cliente" && ctx.obraIds.length === 0
                  ? "Nenhuma obra foi liberada para este login. Peça ao administrador para marcar as obras que você pode ver."
                  : "Nenhuma obra desta integração está vinculada ainda."
          }
          acoes={
            podeEscolher && (
              <ObrasDialog
                {...vinculo}
                trigger={
                  <Button variant="outline" size="sm">
                    <ListPlus />
                    Escolher obras
                  </Button>
                }
              />
            )
          }
        />
        {comHistorico && <Sincronizacoes execucoes={d.execucoes} acoes={admin && d.sincronizavel && <CargaHistorica d={d} meses={d.config.mesesHistorico} />} />}
      </div>
    </>
  );
}
