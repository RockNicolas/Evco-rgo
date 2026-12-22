import { notFound } from "next/navigation";
import { compararAvanco } from "@/features/avanco/comparativo";
import { AvancoView } from "@/features/avanco/components/avanco-view";
import { listarAvanco } from "@/features/avanco/service";
import { requireContext } from "@/features/auth/session";
import { obterObra } from "@/features/obras/queries";

export const metadata = { title: "Avanço físico — EVCO" };

export default async function AvancoPage({ params }: PageProps<"/obras/[obraId]/avanco">) {
  const { obraId } = await params;
  const ctx = await requireContext();
  const obra = await obterObra(ctx, obraId);
  if (!obra) notFound();

  const linhas = await listarAvanco(ctx, obra.id);
  return <AvancoView obraId={obra.id} linhas={linhas} comparativo={compararAvanco(linhas)} isAdmin={ctx.isAdmin} />;
}
