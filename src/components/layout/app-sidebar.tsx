"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import type { Perfil } from "@/features/auth/context";
import { type NavGroup, type NavItem, navFor } from "./nav";

/** O menu fechado mostra só os ícones; aberto, só os nomes. O item da tela atual encosta na página. */
const ITEM =
  "h-9 rounded-r-none px-3 text-[0.9375rem] group-data-[collapsible=icon]:rounded-md group-data-[state=expanded]:[&>svg]:hidden " +
  "data-active:bg-sidebar-primary data-active:font-semibold data-active:text-sidebar-primary-foreground data-active:hover:bg-sidebar-primary data-active:hover:text-sidebar-primary-foreground";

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
    <SidebarGroup key={grupo.id} className="border-t border-sidebar-border py-2 pr-0 first:border-t-0 group-data-[collapsible=icon]:pr-2">
      {grupo.label && <SidebarGroupLabel className="px-3 text-sidebar-foreground/75">{grupo.label}</SidebarGroupLabel>}
      <SidebarGroupContent>
        <SidebarMenu>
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

export function AppSidebar({ perfil }: { perfil: Perfil }) {
  const grupos = navFor({ perfil });

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="px-5 pt-4 pb-3 group-data-[collapsible=icon]:px-2">
        <Link href="/dashboard" aria-label="EVCO, ir para o Painel geral" className="w-fit rounded-sm font-heading text-2xl leading-none font-bold text-white outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring group-data-[collapsible=icon]:mx-auto">
          E<span className="group-data-[collapsible=icon]:hidden">VCO</span>
        </Link>
      </SidebarHeader>
      <SidebarContent className="gap-0">
        <Suspense fallback={<Grupos grupos={grupos} obra={null} />}>
          <GruposComObra grupos={grupos} />
        </Suspense>
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  );
}
