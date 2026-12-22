"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { createContext, type ReactNode, Suspense, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { EsqueletoDaTela } from "@/components/esqueleto-da-tela";
import { cn } from "@/lib/utils";

type Navegacao = { pendente: boolean; iniciar: () => void };

const Ctx = createContext<Navegacao>({ pendente: false, iniciar: () => {} });

export function useNavegacaoPendente() {
  return useContext(Ctx);
}

function mesmaTela(url: URL) {
  return url.pathname === location.pathname && url.search === location.search;
}

/** Mostra o esqueleto assim que a pessoa troca de tela ou de filtro, sem esperar o servidor. */
export function NavegacaoPendente({ children }: { children: ReactNode }) {
  const [pendente, setPendente] = useState(false);
  const iniciar = useCallback(() => setPendente(true), []);
  const concluir = useCallback(() => setPendente(false), []);
  const valor = useMemo(() => ({ pendente, iniciar }), [pendente, iniciar]);

  useEffect(() => {
    const aoClicar = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const alvo = (e.target as HTMLElement | null)?.closest("a");
      if (!alvo || alvo.target === "_blank" || alvo.hasAttribute("download")) return;
      const href = alvo.getAttribute("href");
      if (!href || href.startsWith("#")) return;
      const url = new URL(alvo.href, location.href);
      if (url.origin !== location.origin || url.pathname.startsWith("/api/") || mesmaTela(url)) return;
      iniciar();
    };
    const aoVoltar = () => iniciar();
    document.addEventListener("click", aoClicar);
    window.addEventListener("popstate", aoVoltar);
    return () => {
      document.removeEventListener("click", aoClicar);
      window.removeEventListener("popstate", aoVoltar);
    };
  }, [iniciar]);

  useEffect(() => {
    if (!pendente) return;
    const t = window.setTimeout(() => setPendente(false), 15_000);
    return () => window.clearTimeout(t);
  }, [pendente]);

  return (
    <Ctx.Provider value={valor}>
      <Suspense fallback={null}>
        <ConcluirAoMudar onPronto={concluir} />
      </Suspense>
      <div className="relative flex min-w-0 flex-1 flex-col">
        {pendente && (
          <div className="absolute inset-0 z-10 bg-chao">
            <EsqueletoDaTela />
          </div>
        )}
        {/* O espaço entre os blocos de todas as telas é este: tem de ficar no pai direto deles. */}
        <div className={cn("flex min-w-0 flex-1 flex-col gap-[clamp(1rem,0.7rem+0.6vw,1.75rem)]", pendente && "invisible")} aria-hidden={pendente || undefined}>
          {children}
        </div>
      </div>
    </Ctx.Provider>
  );
}

function ConcluirAoMudar({ onPronto }: { onPronto: () => void }) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  useEffect(() => {
    onPronto();
  }, [pathname, search, onPronto]);
  return null;
}
