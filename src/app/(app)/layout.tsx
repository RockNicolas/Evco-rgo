import { AppSidebar } from "@/components/layout/app-sidebar";
import { ModeToggle } from "@/components/layout/mode-toggle";
import { UserMenu } from "@/components/layout/user-menu";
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
      <AppSidebar perfil={ctx.perfil} />
      <SidebarInset className="min-w-0 bg-chao">
        <header className="flex h-12 shrink-0 items-center gap-2 bg-background px-4 md:px-6">
          <SidebarTrigger className="-ml-1" />
          <div className="ml-auto flex items-center gap-2">
            <ModeToggle />
            <UserMenu nome={ctx.nome} email={ctx.email} perfil={ctx.perfil} />
          </div>
        </header>
        <div className="flex min-w-0 flex-1 flex-col gap-4 p-4 md:p-6">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
