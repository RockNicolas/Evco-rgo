import { Building2, CalendarClock, FileUp, Gauge, HardHat, History, LayoutDashboard, ListTree, type LucideIcon, Plug, ReceiptText, ShoppingCart, Tags, Users } from "lucide-react";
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

/** Grupos separados por uma linha; só a administração tem nome. */
export type NavGroup = { id: string; label?: string; items: NavItem[] };

// Cada fase acrescenta aqui as telas que entrega. Só aparece o que já existe.
const NAV: NavGroup[] = [
  {
    id: "paineis",
    items: [
      { title: "Painel geral", href: "/dashboard", icon: LayoutDashboard, resource: "dashboard" },
      { title: "Painel da obra", href: "/painel-da-obra", icon: Gauge, resource: "dashboard", daObra: true },
    ],
  },
  {
    id: "custos",
    items: [
      { title: "Orçamento", href: "/orcamento", icon: ListTree, resource: "orcamento", daObra: true },
      { title: "Suprimentos", href: "/suprimentos", icon: ShoppingCart, resource: "lancamento", daObra: true },
      { title: "Contas a pagar", href: "/contas-a-pagar", icon: CalendarClock, resource: "lancamento", daObra: true },
      { title: "Contas pagas", href: "/contas-pagas", icon: ReceiptText, resource: "lancamento", daObra: true },
    ],
  },
  {
    id: "obras",
    items: [{ title: "Obras", href: "/obras", icon: HardHat, resource: "obra" }],
  },
  {
    id: "administracao",
    label: "Administração",
    items: [
      { title: "Empresas", href: "/admin/empresas", icon: Building2, resource: "empresa" },
      { title: "Usuários", href: "/admin/usuarios", icon: Users, resource: "usuario" },
      { title: "Categorias", href: "/admin/categorias", icon: Tags, resource: "empresa" },
      { title: "Importações", href: "/importacoes", icon: FileUp, resource: "importacao" },
      { title: "Integrações", href: "/admin/integracoes", icon: Plug, resource: "integracao" },
      { title: "Auditoria", href: "/admin/auditoria", icon: History, resource: "auditoria" },
    ],
  },
];

/** Itens que o perfil pode ver; grupos vazios somem. */
export function navFor(ctx: Pick<AppContext, "perfil">): NavGroup[] {
  return NAV.map((g) => ({ ...g, items: g.items.filter((i) => can(ctx, "ver", i.resource)) })).filter(
    (g) => g.items.length > 0,
  );
}
