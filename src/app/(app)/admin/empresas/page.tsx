import { PageHeader } from "@/components/page-header";
import { listarUsuarios } from "@/features/auth/usuarios-admin";
import { requireAdmin } from "@/features/auth/session";
import { AdministradoresDialog } from "@/features/empresas/components/administradores-dialog";
import { EmpresaFormDialog } from "@/features/empresas/components/empresa-form-dialog";
import { EmpresasTable } from "@/features/empresas/components/empresas-table";
import { listarEmpresas } from "@/features/empresas/service";
import { listarObras } from "@/features/obras/service";
import { getEnv } from "@/server/env";

export const metadata = { title: "Empresas — EVCO" };

export default async function EmpresasPage() {
  const ctx = await requireAdmin();
  const [empresas, usuarios, obras] = await Promise.all([listarEmpresas(ctx), listarUsuarios(), listarObras(ctx)]);

  const empresasAtivas = empresas
    .filter((e) => e.ativo)
    .map((e) => ({ id: e.id, nome: e.nome, licencas: e.licencas, licencasUsadas: e.licencasUsadas }));
  const obrasPorEmpresa: Record<string, { id: string; codigo: string; nome: string }[]> = {};
  for (const o of obras) (obrasPorEmpresa[o.empresaId] ??= []).push({ id: o.id, codigo: o.codigo, nome: o.nome });

  return (
    <>
      <PageHeader
        title="Empresas"
        description="Cada empresa tem o próprio endereço no domínio, o próprio banco, obras, licenças e usuários. Os administradores ficam no botão ao lado."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <AdministradoresDialog usuarios={usuarios} empresas={empresasAtivas} obrasPorEmpresa={obrasPorEmpresa} meuId={ctx.userId} />
            <EmpresaFormDialog urlBase={getEnv().BETTER_AUTH_URL} />
          </div>
        }
      />
      <EmpresasTable data={empresas} empresas={empresasAtivas} usuarios={usuarios} obrasPorEmpresa={obrasPorEmpresa} meuId={ctx.userId} />
    </>
  );
}
