import { redirect } from "next/navigation";

/** A tela saiu da Administração e passou para o Cadastro. */
export default async function IntegracaoAdminRedirect({ params }: PageProps<"/admin/integracoes/[id]">) {
  const { id } = await params;
  redirect(`/integracoes/${id}`);
}
