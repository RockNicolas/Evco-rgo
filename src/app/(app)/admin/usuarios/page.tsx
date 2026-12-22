import { redirect } from "next/navigation";
import { requireAdmin } from "@/features/auth/session";

/** Os usuários passaram a ficar dentro de Empresas. */
export default async function UsuariosPage() {
  await requireAdmin();
  redirect("/admin/empresas");
}
