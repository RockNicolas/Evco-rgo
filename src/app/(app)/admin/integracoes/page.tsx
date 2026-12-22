import { redirect } from "next/navigation";

/** A tela saiu da Administração e passou para o Cadastro. */
export default function IntegracoesAdminRedirect() {
  redirect("/integracoes");
}
