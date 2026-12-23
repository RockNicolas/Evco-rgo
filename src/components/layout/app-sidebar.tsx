"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import { LetrasEvco, SimboloEvco } from "@/components/logo-evco";
import type { Perfil } from "@/features/auth/context";
import { type NavGroup, type NavItem, navFor } from "./nav";

const PERFIL_LABEL: Record<Perfil, string> = {
  admin: "Administrador",
  empresa: "Empresa",
  cliente: "Cliente",
  sem_acesso: "Sem acesso",
};

/** Ícone e nome juntos. O item da tela atual vira um bloco arredondado, sem colar na página. */
const ITEM =
  "h-10 rounded-xl px-3 text-base " +
  "data-active:bg-sidebar-primary data-active:font-semibold data-active:text-sidebar-primary-foreground " +
  "data-active:hover:bg-sidebar-primary data-active:hover:text-sidebar-primary-foreground";

function Item({ item, obra }: { item: NavItem; obra: string | null }) {
  const pathname = usePathname();
  const ativo = pathname === item.href || pathname.startsWith(`${item.href}/`);
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={ativo} tooltip={item.title} className={ITEM}>
        <Link href={item.daObra && obra ? `${item.href}?obra=${encodeURIComponent(obra)}` : item.href} aria-current={ativo ? "page" : undefined}>
          <item.icon />
          <span>{item.title}</span>
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

function Grupos({ grupos, obra }: { grupos: NavGroup[]; obra: string | null }) {
  return grupos.map((grupo) => (
    <SidebarGroup key={grupo.id} className="px-3 py-1.5 group-data-[collapsible=icon]:px-2">
      <SidebarGroupLabel className="h-7 px-3 text-xs font-medium tracking-wide text-sidebar-foreground/60">{grupo.label}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu className="gap-1">
          {grupo.items.map((item) => (
            <Item key={item.href} item={item} obra={obra} />
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  ));
}

/** Quem está vendo uma obra continua nela ao trocar de tela. */
function GruposComObra({ grupos }: { grupos: NavGroup[] }) {
  return <Grupos grupos={grupos} obra={useSearchParams().get("obra")} />;
}

export function AppSidebar({ perfil, nome, empresaDoEndereco }: { perfil: Perfil; nome: string; empresaDoEndereco?: string | null }) {
  const grupos = navFor({ perfil, empresaDoEndereco });

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="px-6 pt-5 pb-3 group-data-[collapsible=icon]:px-2">
        <Link href="/dashboard" aria-label="EVCO, ir para o Painel geral" className="flex w-fit items-center gap-3 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring group-data-[collapsible=icon]:mx-auto">
          <SimboloEvco className="h-11 w-auto group-data-[collapsible=icon]:h-8" />
          <span className="grid gap-1 group-data-[collapsible=icon]:hidden">
            <LetrasEvco className="h-[1.55rem] w-auto justify-self-start" />
            <span className="text-xs leading-tight whitespace-nowrap text-sidebar-foreground/70">Resultado por obra</span>
          </span>
        </Link>
      </SidebarHeader>
      <SidebarContent className="gap-1">
        <Suspense fallback={<Grupos grupos={grupos} obra={null} />}>
          <GruposComObra grupos={grupos} />
        </Suspense>
      </SidebarContent>
      <SidebarFooter className="px-3 pb-4 group-data-[collapsible=icon]:px-2">
        <div className="rounded-xl bg-sidebar-accent px-3 py-2.5 group-data-[collapsible=icon]:hidden">
          <p className="truncate text-sm font-medium text-white">{nome}</p>
          <p className="text-xs text-sidebar-foreground/70">{PERFIL_LABEL[perfil]}</p>
        </div>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
