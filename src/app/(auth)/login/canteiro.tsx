"use client";

import { Pause, Play } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useHydrated } from "@/lib/use-hydrated";
import { cn } from "@/lib/utils";
import { FachadaDaObra } from "./fachada-da-obra";
import { ObraPesada } from "./obra-pesada";
import { ObraDeSaneamento } from "./obra-de-saneamento";

const OBRAS = [
  { nome: "Edificação", Desenho: FachadaDaObra },
  { nome: "Saneamento", Desenho: ObraDeSaneamento },
  { nome: "Obra pesada", Desenho: ObraPesada },
];

/**
 * O fundo da tela de entrada: as obras passam uma a uma no mesmo chão, e o formulário (`children`) é a placa.
 * Quem marca o tempo é a animação da linha embaixo do nome: pausar a troca ou pedir menos movimento no sistema
 * desliga a linha, e com ela a troca.
 */
export function Canteiro({ children }: { children: ReactNode }) {
  const hidratado = useHydrated();
  const [atual, setAtual] = useState(0);
  const [parado, setParado] = useState(false);
  return (
    <main className="flex min-h-svh flex-col overflow-hidden bg-(--ceu) [--ceu:var(--chao)] [--poste:color-mix(in_srgb,var(--foreground)_70%,var(--chao))]">
      <div className="relative mx-auto flex w-full max-w-[min(100%,90rem)] flex-1 items-end justify-center px-5 pt-20 [--pe:1.5rem] lg:justify-end lg:px-12 lg:pt-3 lg:[--pe:clamp(1.5rem,30svh-9rem,12svh)]">
        {/* Em tela estreita a obra fica atrás da placa. No celular dela só se vê o alto: é cortada no pé da placa. */}
        {OBRAS.map(
          ({ nome, Desenho }, i) =>
            (i === 0 || hidratado) && (
              <div
                key={nome}
                data-em-cena={i === atual || undefined}
                className={cn(
                  "absolute inset-0 hidden justify-center overflow-hidden pt-4 opacity-0 max-sm:bottom-(--pe) lg:right-[31rem] lg:overflow-visible lg:pt-10",
                  "data-em-cena:flex data-em-cena:opacity-100",
                  "transition-[opacity,display] transition-discrete duration-500 motion-reduce:transition-none data-em-cena:starting:opacity-0",
                )}
              >
                <Desenho className="h-[max(33rem,calc(100svh-26rem))] w-auto shrink-0 sm:size-full sm:min-w-0 sm:shrink lg:mr-2 lg:ml-[21.5%]" />
              </div>
            ),
        )}
        <div className="relative w-full max-w-sm pb-(--pe) lg:max-w-[28rem]">
          {children}
          <span aria-hidden className="absolute bottom-0 left-12 h-(--pe) w-1.5 bg-(--poste)" />
          <span aria-hidden className="absolute right-12 bottom-0 h-(--pe) w-1.5 bg-(--poste)" />
        </div>
      </div>
      <div className="border-t-2 border-foreground bg-background">
        <div aria-hidden className="h-2 bg-[repeating-linear-gradient(-55deg,transparent_0_4px,color-mix(in_srgb,var(--foreground)_60%,transparent)_4.7px_5.1px,transparent_5.8px_6px)]" />
        <div className="mx-auto flex w-full max-w-[min(100%,90rem)] flex-col items-center px-5 pb-5 lg:flex-row lg:items-start lg:justify-between lg:px-12 lg:pt-[clamp(1rem,22svh-6.5rem,min(6svh,3rem))] lg:pb-3">
          <div className="w-full max-w-sm lg:w-auto lg:max-w-none">
            <p className="hidden font-heading text-2xl leading-tight font-semibold lg:block xl:text-3xl">Do orçado ao pago, obra por obra.</p>
            <div role="group" aria-label="Obra do desenho" className="flex items-center gap-x-5 lg:mt-1">
              {OBRAS.map(({ nome }, i) => (
                <button
                  key={nome}
                  type="button"
                  aria-pressed={i === atual}
                  onClick={() => setAtual(i)}
                  className="relative h-10 rounded-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:text-foreground"
                >
                  {nome}
                  {i === atual && (
                    <span aria-hidden className="absolute inset-x-0 bottom-1.5 h-0.5 bg-foreground/20">
                      <span
                        className={cn("block h-full origin-left bg-foreground", !parado && "motion-safe:animate-[obra-em-cena_8s_linear]")}
                        onAnimationEnd={() => setAtual((n) => (n + 1) % OBRAS.length)}
                      />
                    </span>
                  )}
                </button>
              ))}
              <button
                type="button"
                aria-label={parado ? "Voltar a passar as obras" : "Parar de passar as obras"}
                onClick={() => setParado((p) => !p)}
                className="ml-auto grid size-10 place-items-center rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:hidden lg:ml-0"
              >
                {parado ? <Play className="size-4" /> : <Pause className="size-4" />}
              </button>
            </div>
          </div>
          <p className="w-full max-w-sm text-balance text-muted-foreground lg:w-[28rem] lg:max-w-none lg:shrink-0">Não tem acesso ou esqueceu a senha? Fale com o administrador do EVCO.</p>
        </div>
      </div>
    </main>
  );
}
