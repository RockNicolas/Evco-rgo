"use client";

import { ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useTransition } from "react";
import { useNavegacaoPendente } from "@/components/navegacao-pendente";
import { cn } from "@/lib/utils";

/**
 * Filtros por GET: a escolha vai para a URL, que fica compartilhável, e a tela se atualiza na hora. Sem
 * JavaScript, é um formulário comum com o botão Aplicar. Campos vazios não sujam o endereço.
 */
export function FormFiltros({ action, children, rotulo }: { action: string; children: ReactNode; rotulo: string }) {
  const router = useRouter();
  const [carregando, iniciar] = useTransition();
  const navegacao = useNavegacaoPendente();

  function enviar(form: HTMLFormElement) {
    const q = new URLSearchParams();
    // O que se digita perde os espaços das pontas; o campo escondido repete a URL como ela está.
    const escondidos = new Set(Array.from(form.querySelectorAll<HTMLInputElement>("input[type=hidden]"), (campo) => campo.name));
    for (const [nome, valor] of new FormData(form)) if (typeof valor === "string" && valor.trim() !== "") q.append(nome, escondidos.has(nome) ? valor : valor.trim());
    const texto = q.toString();
    navegacao.iniciar();
    iniciar(() => router.push(texto ? `${action}?${texto}` : action, { scroll: false }));
  }

  return (
    <form
      method="get"
      action={action}
      aria-label={rotulo}
      aria-busy={carregando}
      className={cn("flex flex-wrap items-center gap-2 transition-opacity", carregando && "pointer-events-none opacity-60")}
      onSubmit={(e) => {
        e.preventDefault();
        enviar(e.currentTarget);
      }}
      onChange={(e) => {
        // Texto só é buscado no Enter; escolhas valem na hora.
        const campo = e.target as HTMLElement;
        if (campo instanceof HTMLSelectElement || (campo instanceof HTMLInputElement && campo.type === "month" && campo.validity.valid)) enviar(e.currentTarget);
      }}
    >
      {children}
      <noscript>
        <button type="submit" className="h-8 rounded-md border px-3 text-sm">
          Aplicar
        </button>
      </noscript>
    </form>
  );
}

type Opcao = { value: string; label: string };

/** "Unidade: todas ▾": o rótulo fica dentro do campo. É um <select> do navegador, com teclado e celular de graça. */
export function FiltroSelect({ name, rotulo, valor, opcoes, className }: { name: string; rotulo: string; valor?: string; opcoes: Opcao[]; className?: string }) {
  return (
    <label className={cn("relative flex h-8 max-w-72 items-center rounded-md border bg-background pl-2.5 text-sm focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/40 hover:border-input", className)}>
      <span className="shrink-0 text-muted-foreground">{rotulo}:</span>
      {/* key: ao trocar a URL, o campo volta a mostrar o que ela diz. */}
      <select key={valor ?? ""} name={name} defaultValue={valor ?? ""} className="field-sizing-content h-full min-w-0 flex-1 cursor-pointer appearance-none truncate bg-transparent pr-7 pl-1.5 outline-none">
        {opcoes.map((o) => (
          <option key={o.value} value={o.value} className="bg-popover text-popover-foreground">
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute right-2 size-3.5" />
    </label>
  );
}

const OPCAO = "bg-popover font-sans text-sm font-normal text-popover-foreground";

/** A escolha que muda tudo o que vem embaixo: aparece como título, não como mais um campo. */
function EmDestaque({ name, rotulo, valor, todas, children }: { name: string; rotulo: string; valor?: string; todas?: string; children: ReactNode }) {
  return (
    <label className="relative mr-1 flex h-8 max-w-full items-center rounded-md focus-within:ring-3 focus-within:ring-ring/40">
      <span className="sr-only">{rotulo}</span>
      <select key={valor ?? ""} name={name} defaultValue={valor ?? ""} className="field-sizing-content h-full max-w-[min(26rem,80vw)] cursor-pointer appearance-none truncate bg-transparent pr-7 font-heading text-lg font-semibold outline-none">
        {todas && (
          <option value="" className={OPCAO}>
            {todas}
          </option>
        )}
        {children}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute right-1 size-4" />
    </label>
  );
}

type ObraOpcao = { id: string; codigo: string; nome: string; empresaNome: string };

export function SeletorDeObra({ obras, valor, todas }: { obras: ObraOpcao[]; valor?: string; todas?: string }) {
  const empresas = [...new Set(obras.map((o) => o.empresaNome))];
  const opcao = (o: ObraOpcao) => (
    <option key={o.id} value={o.id} className={OPCAO}>
      {o.nome} ({o.codigo})
    </option>
  );
  return (
    <EmDestaque name="obra" rotulo="Obra" valor={valor} todas={todas}>
      {empresas.length > 1
        ? empresas.map((nome) => (
            <optgroup key={nome} label={nome} className="bg-popover font-sans text-sm text-popover-foreground">
              {obras.filter((o) => o.empresaNome === nome).map(opcao)}
            </optgroup>
          ))
        : obras.map(opcao)}
    </EmDestaque>
  );
}

/** Quem só tem uma empresa vê o nome dela, sem nada para escolher. */
export function SeletorDeEmpresa({ empresas, valor }: { empresas: { id: string; nome: string }[]; valor?: string }) {
  if (empresas.length < 2) return empresas[0] ? <span className="mr-2 font-heading text-lg font-semibold">{empresas[0].nome}</span> : null;
  return (
    <EmDestaque name="empresa" rotulo="Empresa" valor={valor} todas="Todas as empresas">
      {empresas.map((e) => (
        <option key={e.id} value={e.id} className={OPCAO}>
          {e.nome}
        </option>
      ))}
    </EmDestaque>
  );
}
