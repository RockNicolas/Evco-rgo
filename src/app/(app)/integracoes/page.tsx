import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { can } from "@/features/auth/policies";
import { requireContext } from "@/features/auth/session";
import { listarEmpresas } from "@/features/empresas/service";
import { IntegracaoFormDialog } from "@/features/integracoes/components/integracao-form-dialog";
import { IntegracoesTable } from "@/features/integracoes/components/integracoes-table";
import { listarIntegracoes } from "@/features/integracoes/service";

export const metadata = { title: "Integrações — EVCO" };

export default async function IntegracoesPage() {
  const ctx = await requireContext();
  if (!can(ctx, "ver", "integracao")) notFound();
  const admin = can(ctx, "criar", "integracao");
  const [integracoes, empresas] = await Promise.all([listarIntegracoes(ctx), admin ? listarEmpresas(ctx) : Promise.resolve([])]);
  if (!admin && integracoes.length === 1) redirect(`/integracoes/${integracoes[0]!.id}`);

  return (
    <>
      <PageHeader
        title="Integrações"
        description={
          admin
            ? "Conecte o ERP de cada empresa (Sienge) para trazer custos, receitas, orçamento e avanço físico automaticamente. Os dados chegam pelo mesmo caminho das planilhas e podem ser reprocessados sem duplicar."
            : "Como está a ligação com o ERP: situação, última sincronização e a cota de consultas BULK e REST do dia."
        }
        actions={admin ? <IntegracaoFormDialog empresas={empresas.filter((e) => e.ativo).map((e) => ({ id: e.id, nome: e.nome }))} /> : undefined}
      />
      {!admin && integracoes.length === 0 ? (
        <p className="rounded-2xl border border-linha bg-card px-4 py-6 text-sm text-muted-foreground shadow-bloco">
          Esta empresa ainda não tem integração com o ERP. Quando o administrador conectar, a situação e a cota do dia aparecem aqui.
        </p>
      ) : (
        <IntegracoesTable data={integracoes} />
      )}
    </>
  );
}
