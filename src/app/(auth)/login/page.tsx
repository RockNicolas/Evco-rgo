import { Canteiro } from "./canteiro";
import { LoginForm } from "./login-form";

export const metadata = { title: "Entrar — EVCO" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next } = await searchParams;
  return (
    <Canteiro>
      <LoginForm next={typeof next === "string" ? next : undefined} />
    </Canteiro>
  );
}
