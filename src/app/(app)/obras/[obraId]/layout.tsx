import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BarraDaTela } from "@/components/barra-da-tela";
import { requireContext } from "@/features/auth/session";
import { listarEmpresas } from "@/features/empresas/service";
import { ObraFormDialog } from "@/features/obras/components/obra-form-dialog";
import { ObraStatusBadge } from "@/features/obras/components/obra-status-badge";
import { obterObra } from "@/features/obras/queries";
import { ObraTabs } from "./obra-tabs";

export default async function ObraLayout({ children, params }: LayoutProps<"/obras/[obraId]">) {
  const { obraId } = await params;
  const ctx = await requireContext();
  const obra = await obterObra(ctx, obraId);
  if (!obra) notFound();

  const empresas = ctx.isAdmin
    ? (await listarEmpresas(ctx)).map((e) => ({ id: e.id, nome: e.nome }))
    : [{ id: obra.empresaId, nome: obra.empresaNome }];

  return (
    <>
      <BarraDaTela>
        <Link href="/obras" className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ChevronLeft className="size-4" />
          Obras
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="grid gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">
                {obra.codigo} — {obra.nome}
              </h1>
              <ObraStatusBadge status={obra.status} />
            </div>
            <p className="text-sm text-muted-foreground">{obra.empresaNome}</p>
          </div>
          {ctx.isAdmin && <ObraFormDialog obra={obra} empresas={empresas} triggerVariant="button" />}
        </div>
        <ObraTabs obraId={obra.id} />
      </BarraDaTela>
      {children}
    </>
  );
}
