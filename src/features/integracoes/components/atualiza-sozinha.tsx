"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Relê os dados da tela a cada 4 segundos. A página só a inclui enquanto há sincronização na fila ou rodando. */
export function AtualizaSozinha() {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(t);
  }, [router]);
  return null;
}
