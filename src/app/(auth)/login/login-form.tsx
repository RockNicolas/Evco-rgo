"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CircleAlert, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LogoEvco } from "@/components/logo-evco";
import { authClient } from "@/lib/auth-client";
import { safeNextPath } from "@/lib/redirect";
import { useHydrated } from "@/lib/use-hydrated";
import { cn } from "@/lib/utils";

const schema = z.object({
  email: z.email("Informe um e-mail válido"),
  password: z.string().min(1, "Informe a senha"),
});
type Values = z.infer<typeof schema>;

const MENSAGENS: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "E-mail ou senha incorretos.",
  BANNED_USER: "Este usuário está desativado. Procure o administrador.",
  TOO_MANY_REQUESTS: "Muitas tentativas. Aguarde um instante e tente de novo.",
  SEM_CONEXAO: "Sem conexão com o EVCO. Confira sua internet e tente de novo.",
};

/**
 * 16px no campo: abaixo disso o iPhone aproxima a tela sozinho ao tocar. O preenchimento automático do navegador
 * pinta o campo de azul e só aceita ser coberto por uma sombra interna.
 */
const CAMPO =
  "h-11 px-3 text-base md:text-base autofill:[-webkit-text-fill-color:var(--foreground)] " +
  "autofill:inset-shadow-[0_0_0_3rem_var(--card)] dark:autofill:inset-shadow-[0_0_0_3rem_color-mix(in_srgb,var(--input)_30%,var(--card))]";

export function LoginForm({ next, criado, empresa }: { next?: string; criado?: boolean; empresa?: string }) {
  const router = useRouter();
  const hidratado = useHydrated();
  const [erro, setErro] = useState<string | null>(null);
  const [senhaVisivel, setSenhaVisivel] = useState(false);
  // Continua ocupado até a próxima tela aparecer: a primeira pode levar alguns segundos.
  const [navegando, navegar] = useTransition();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  async function onSubmit(values: Values) {
    setErro(null);
    setSenhaVisivel(false);
    const { error } = await authClient.signIn
      .email({ email: values.email, password: values.password })
      .catch(() => ({ error: { code: "SEM_CONEXAO", status: 0 } }));
    if (error) {
      // O limite de tentativas responde 429 sem código.
      const codigo = error.status === 429 ? "TOO_MANY_REQUESTS" : (error.code ?? "");
      setErro(MENSAGENS[codigo] ?? "Não foi possível entrar. Tente novamente.");
      return;
    }
    navegar(() => {
      router.replace(safeNextPath(next));
      router.refresh();
    });
  }

  const ocupado = isSubmitting || navegando;
  return (
    <div className="relative rounded-sm border-2 border-foreground bg-card px-6 py-6 text-card-foreground shadow-[0_0_0_6px_var(--ceu)] sm:px-8 sm:py-8">
      <h1 className="flex items-center gap-3">
        <LogoEvco tamanho={56} className="size-14 rounded-xl" />
        <span className="font-heading text-4xl leading-none font-bold tracking-wide">
          <span className="sr-only">Entrar no </span>EVCO
        </span>
      </h1>
      <p className="mt-2 text-base text-muted-foreground">
        {empresa
          ? `Entre no endereço de ${empresa}.`
          : criado
            ? "Login principal criado. Entre com o e-mail e a senha que você acabou de cadastrar."
            : "Entre com seu e-mail e senha."}
      </p>
      {/* method=post: se o envio ocorrer antes do JS carregar, e-mail e senha NÃO vão para a URL. */}
      <form method="post" onSubmit={handleSubmit(onSubmit)} className="mt-5 grid gap-4 sm:mt-6 sm:gap-5" noValidate>
        {erro && (
          <Alert variant="destructive" role="alert" className="border-destructive/50 px-3 py-2.5">
            <CircleAlert />
            <AlertDescription>{erro}</AlertDescription>
          </Alert>
        )}
        <div className="grid gap-2">
          <Label htmlFor="email">E-mail</Label>
          <Input id="email" type="email" autoComplete="username" aria-invalid={!!errors.email} className={CAMPO} {...register("email")} />
          {errors.email && <p className="text-sm text-destructive">{errors.email.message}</p>}
        </div>
        <div className="grid gap-2">
          <Label htmlFor="password">Senha</Label>
          <div className="relative">
            <Input
              id="password"
              type={senhaVisivel ? "text" : "password"}
              autoComplete="current-password"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={!!errors.password}
              className={cn(CAMPO, "pr-24 [&::-ms-reveal]:hidden")}
              {...register("password")}
            />
            <button
              type="button"
              onClick={() => setSenhaVisivel((v) => !v)}
              className="absolute inset-y-1 right-1 rounded-sm px-3 text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {senhaVisivel ? "Ocultar" : "Mostrar"}
              <span className="sr-only"> senha</span>
            </button>
          </div>
          {errors.password && <p className="text-sm text-destructive">{errors.password.message}</p>}
        </div>
        <Button type="submit" disabled={!hidratado || ocupado} className="mt-1 h-11 bg-clip-border text-base font-semibold">
          {ocupado && <Loader2 className="animate-spin" />}
          {ocupado ? "Entrando" : "Entrar"}
        </Button>
      </form>
    </div>
  );
}
