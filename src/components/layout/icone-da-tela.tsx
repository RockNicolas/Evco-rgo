"use client";

import { usePathname } from "next/navigation";
import { navFor } from "./nav";

/** O desenho da tela ao lado do título: o mesmo do menu. */
export function IconeDaTela() {
  const pathname = usePathname();
  const item = navFor({ perfil: "admin" })
    .flatMap((g) => g.items)
    .find((i) => pathname === i.href || pathname.startsWith(`${i.href}/`));
  if (!item) return null;
  return (
    <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-xl bg-sidebar text-sidebar-primary shadow-bloco">
      <item.icon className="size-5.5" />
    </span>
  );
}
