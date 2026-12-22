import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { can } from "@/features/auth/policies";
import { requireContext } from "@/features/auth/session";
import { listarEmpresas } from "@/features/empresas/service";
import { ImportacoesTable } from "@/features/importacoes/components/importacoes-table";
import { ModeloDownload } from "@/features/importacoes/components/modelo-download";
import { UploadForm } from "@/features/importacoes/components/upload-form";
import { listarImportacoes } from "@/features/importacoes/service";

export const metadata = { title: "Importações — EVCO" };

export default async function ImportacoesPage() {
  const ctx = await requireContext();
  if (!can(ctx, "ver", "importacao")) notFound();
  const podeImportar = can(ctx, "importar", "importacao");
  const historico = ctx.isAdmin || ctx.perfil === "empresa";
  const [importacoes, empresas] = await Promise.all([
    historico ? listarImportacoes(ctx) : Promise.resolve([]),
    podeImportar ? listarEmpresas(ctx) : Promise.resolve([]),
  ]);

  return (
    <>
      <PageHeader
        title="Importações"
        description={
          podeImportar
            ? "Envie planilhas de lançamentos, orçamento e avanço físico no modelo padrão. Antes de gravar, você confere uma prévia e os erros por linha."
            : "Baixe o modelo padrão de lançamentos, orçamento e avanço físico. O envio fica com o administrador."
        }
      />
      {podeImportar ? <UploadForm empresas={empresas.filter((e) => e.ativo).map((e) => ({ id: e.id, nome: e.nome }))} /> : <ModeloDownload envioPeloAdmin={false} />}
      {historico && (
        <section className="grid gap-3">
          <h2 className="text-lg font-medium">Histórico</h2>
          <ImportacoesTable data={importacoes} />
        </section>
      )}
    </>
  );
}
