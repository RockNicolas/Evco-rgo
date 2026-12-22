import { FachadaDaObra } from "./fachada-da-obra";
import { LoginForm } from "./login-form";

export const metadata = { title: "Entrar — EVCO" };

/** O formulário é a placa da obra: fica de pé no mesmo chão do prédio. */
export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next } = await searchParams;
  return (
    <main className="flex min-h-svh flex-col overflow-hidden bg-(--ceu) [--ceu:var(--chao)] [--poste:color-mix(in_srgb,var(--foreground)_70%,var(--chao))]">
      <div className="relative mx-auto flex w-full max-w-6xl flex-1 items-end justify-center px-5 pt-20 lg:justify-end lg:px-12 lg:pt-10 2xl:max-w-7xl">
        {/* Em tela estreita o prédio fica atrás da placa. No celular dele só se vê o alto, e a altura mínima esconde a base. */}
        <div className="absolute inset-0 flex justify-center overflow-hidden pt-4 lg:right-[28rem] lg:overflow-visible lg:pt-10 lg:pr-4 lg:pl-40 xl:pl-44">
          <FachadaDaObra className="h-[max(33rem,calc(100svh-26rem))] w-auto shrink-0 sm:size-full sm:shrink" />
        </div>
        <div className="relative w-full max-w-sm pb-6 lg:max-w-[25rem] lg:pb-[12svh]">
          <LoginForm next={typeof next === "string" ? next : undefined} />
          <span aria-hidden className="absolute bottom-0 left-12 h-6 w-1.5 bg-(--poste) lg:h-[12svh]" />
          <span aria-hidden className="absolute right-12 bottom-0 h-6 w-1.5 bg-(--poste) lg:h-[12svh]" />
        </div>
      </div>
      <div className="border-t-2 border-foreground bg-background">
        <div aria-hidden className="h-2 opacity-60 bg-[repeating-linear-gradient(-55deg,transparent_0_4px,var(--foreground)_4.7px_5.1px,transparent_5.8px_6px)]" />
        <div className="mx-auto flex w-full max-w-6xl items-start justify-center px-5 pt-4 pb-5 lg:justify-between lg:px-12 lg:pt-7 lg:pb-10 2xl:max-w-7xl">
          <p className="hidden font-heading text-3xl leading-tight font-semibold lg:block">Do orçado ao pago, obra por obra.</p>
          <p className="w-full max-w-sm text-balance text-muted-foreground lg:max-w-[25rem]">Não tem acesso ou esqueceu a senha? Fale com o administrador do EVCO.</p>
        </div>
      </div>
    </main>
  );
}
