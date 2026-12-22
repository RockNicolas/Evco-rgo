"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CircleAlert, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LogoEvco } from "@/components/logo-evco";
import { criarPrimeiroAdminAction } from "@/features/auth/primeiro-admin-actions";
import { type PrimeiroAdminInput, primeiroAdminSchema } from "@/features/auth/primeiro-admin-schema";
import { useHydrated } from "@/lib/use-hydrated";

const CAMPO =
  "h-11 px-3 text-base md:text-base autofill:[-webkit-text-fill-color:var(--foreground)] " +
  "autofill:inset-shadow-[0_0_0_3rem_var(--card)] dark:autofill:inset-shadow-[0_0_0_3rem_color-mix(in_srgb,var(--input)_30%,var(--card))]";

export function PrimeiroAcessoForm() {
  const router = useRouter();
  const hidratado = useHydrated();
  const [erro, setErro] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<PrimeiroAdminInput>({ resolver: zodResolver(primeiroAdminSchema) });

  async function onSubmit(values: PrimeiroAdminInput) {
    setErro(null);
    const r = await criarPrimeiroAdminAction(values);
    if (!r.ok) {
      setErro(r.error);
      return;
    }
    router.replace("/login?criado=1");
    router.refresh();
  }

  return (
    <div className="relative rounded-sm border-2 border-foreground bg-card px-6 py-6 text-card-foreground shadow-[0_0_0_6px_var(--ceu)] sm:px-8 sm:py-8">
      <h1 className="flex items-center gap-3">
        <LogoEvco tamanho={56} className="size-14 rounded-xl" />
        <span className="font-heading text-4xl leading-none font-bold tracking-wide">
          <span className="sr-only">Primeiro acesso ao </span>EVCO
        </span>
      </h1>
      <p className="mt-2 text-base text-muted-foreground">Crie o login principal. Com ele você cadastra as empresas, as licenças e as obras.</p>
      <form method="post" onSubmit={handleSubmit(onSubmit)} className="mt-5 grid gap-4 sm:mt-6 sm:gap-5" noValidate>
        {erro && (
          <Alert variant="destructive" role="alert" className="border-destructive/50 px-3 py-2.5">
            <CircleAlert />
            <AlertDescription>{erro}</AlertDescription>
          </Alert>
        )}
        <div className="grid gap-2">
          <Label htmlFor="nome">Nome</Label>
          <Input id="nome" autoComplete="name" aria-invalid={!!errors.nome} className={CAMPO} {...register("nome")} />
          {errors.nome && <p className="text-sm text-destructive">{errors.nome.message}</p>}
        </div>
        <div className="grid gap-2">
          <Label htmlFor="email">E-mail</Label>
          <Input id="email" type="email" autoComplete="username" aria-invalid={!!errors.email} className={CAMPO} {...register("email")} />
          {errors.email && <p className="text-sm text-destructive">{errors.email.message}</p>}
        </div>
        <div className="grid gap-2">
          <Label htmlFor="senha">Senha</Label>
          <Input id="senha" type="password" autoComplete="new-password" aria-invalid={!!errors.senha} className={CAMPO} {...register("senha")} />
          {errors.senha && <p className="text-sm text-destructive">{errors.senha.message}</p>}
        </div>
        <div className="grid gap-2">
          <Label htmlFor="confirmar">Confirmar senha</Label>
          <Input id="confirmar" type="password" autoComplete="new-password" aria-invalid={!!errors.confirmar} className={CAMPO} {...register("confirmar")} />
          {errors.confirmar && <p className="text-sm text-destructive">{errors.confirmar.message}</p>}
        </div>
        <Button type="submit" disabled={!hidratado || isSubmitting} className="mt-1 h-11 bg-clip-border text-base font-semibold">
          {isSubmitting && <Loader2 className="animate-spin" />}
          {isSubmitting ? "Criando" : "Criar login principal"}
        </Button>
      </form>
    </div>
  );
}
