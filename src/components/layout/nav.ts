import { BookCheck, Building2, CalendarClock, CalendarRange, FileUp, Gauge, HardHat, History, LayoutDashboard, ListTree, type LucideIcon, Plug, ReceiptText, ShoppingCart, Tags } from "lucide-react";
import type { AppContext } from "@/features/auth/context";
import { can, type Resource } from "@/features/auth/policies";

export type NavItem = {
  title: string;
  href: string;
  icon: LucideIcon;
  /** Recurso exigido para ver o item (matriz em features/auth/policies.ts). */
  resource: Resource;
  /** Tela de uma obra: o menu leva junto a obra escolhida (`?obra=`). */
  daObra?: boolean;
};

/** Cada grupo é um módulo do menu. */
export type NavGroup = { id: string; label: string; items: NavItem[] };

// Cada fase acrescenta aqui as telas que entrega. Só aparece o que já existe.
const NAV: NavGroup[] = [
  {
    id: "paineis",
    label: "Painéis",
    items: [
      { title: "Painel geral", href: "/dashboard", icon: LayoutDashboard, resource: "dashboard" },
      { title: "Painel da obra", href: "/painel-da-obra", icon: Gauge, resource: "dashboard", daObra: true },
      { title: "RGO mensal", href: "/rgo-mensal", icon: BookCheck, resource: "dashboard", daObra: true },
    ],
  },
  {
    id: "custos",
    label: "Custos",
    items: [
      { title: "Orçamento", href: "/orcamento", icon: ListTree, resource: "orcamento", daObra: true },
      { title: "Planejamento", href: "/planejamento", icon: CalendarRange, resource: "orcamento", daObra: true },
      { title: "Suprimentos", href: "/suprimentos", icon: ShoppingCart, resource: "lancamento", daObra: true },
      { title: "Contas a pagar", href: "/contas-a-pagar", icon: CalendarClock, resource: "lancamento", daObra: true },
      { title: "Contas pagas", href: "/contas-pagas", icon: ReceiptText, resource: "lancamento", daObra: true },
    ],
  },
  {
    id: "obras",
    label: "Cadastro",
    items: [
      { title: "Obras", href: "/obras", icon: HardHat, resource: "obra" },
      { title: "Importações", href: "/importacoes", icon: FileUp, resource: "importacao" },
      { title: "Integrações", href: "/integracoes", icon: Plug, resource: "integracao" },
    ],
  },
  {
    id: "administracao",
    label: "Administração",
    items: [
      { title: "Empresas", href: "/admin/empresas", icon: Building2, resource: "empresa" },
      { title: "Categorias", href: "/admin/categorias", icon: Tags, resource: "empresa" },
      { title: "Auditoria", href: "/admin/auditoria", icon: History, resource: "auditoria" },
    ],
  },
];

/** Itens que o perfil pode ver; grupos vazios somem. */
export function navFor(ctx: Pick<AppContext, "perfil"> & { empresaDoEndereco?: string | null }): NavGroup[] {
  return NAV.map((g) => ({
    ...g,
    items: g.items.filter((i) => can(ctx, "ver", i.resource) && !(ctx.empresaDoEndereco && g.id === "administracao")),
  })).filter((g) => g.items.length > 0);
}
