import { AppSidebar } from "@/components/layout/app-sidebar";
import { UserMenu } from "@/components/layout/user-menu";
import { NavegacaoPendente } from "@/components/navegacao-pendente";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { requireContext } from "@/features/auth/session";
import { SemAcesso } from "./sem-acesso";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const ctx = await requireContext();

  if (ctx.perfil === "sem_acesso") {
    return <SemAcesso nome={ctx.nome} email={ctx.email} />;
  }

  return (
    <SidebarProvider>
      <AppSidebar perfil={ctx.perfil} nome={ctx.nome} empresaDoEndereco={ctx.empresaDoEndereco} />
      <SidebarInset className="min-w-0 bg-chao">
        <header className="flex h-[clamp(3rem,2.6rem+0.5vw,4rem)] shrink-0 items-center gap-2 bg-background px-[clamp(1rem,0.6rem+1vw,2.5rem)]">
          <SidebarTrigger className="-ml-1" />
          <div className="ml-auto flex items-center gap-2">
            <UserMenu nome={ctx.nome} email={ctx.email} perfil={ctx.perfil} />
          </div>
        </header>
        <div className="flex min-w-0 flex-1 flex-col p-[clamp(1rem,0.6rem+1vw,2.5rem)]">
          <NavegacaoPendente>{children}</NavegacaoPendente>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
