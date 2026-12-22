import { redirect } from "next/navigation";
import { existeAdministrador } from "@/features/auth/primeiro-admin";
import { Canteiro } from "./canteiro";
import { LoginForm } from "./login-form";

export const metadata = { title: "Entrar — EVCO" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (!(await existeAdministrador())) redirect("/primeiro-acesso");
  const { next, criado } = await searchParams;
  return (
    <Canteiro>
      <LoginForm next={typeof next === "string" ? next : undefined} criado={criado === "1"} />
    </Canteiro>
  );
}
