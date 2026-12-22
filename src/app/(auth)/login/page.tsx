import { redirect } from "next/navigation";
import { existeAdministrador } from "@/features/auth/primeiro-admin";
import { getContextOrNull } from "@/features/auth/session";
import { Canteiro } from "./canteiro";
import { LoginForm } from "./login-form";

export const metadata = { title: "Entrar — EVCO" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (!(await existeAdministrador())) redirect("/primeiro-acesso");
  // Só sai daqui quem tem sessão válida; o proxy não faz isso porque vê apenas o cookie.
  if (await getContextOrNull()) redirect("/dashboard");
  const { next, criado } = await searchParams;
  return (
    <Canteiro>
      <LoginForm next={typeof next === "string" ? next : undefined} criado={criado === "1"} />
    </Canteiro>
  );
}
