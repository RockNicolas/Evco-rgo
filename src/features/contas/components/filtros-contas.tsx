import { Search } from "lucide-react";
import { FiltroSelect, FormFiltros, SeletorDeObra } from "@/components/painel/filtros";
import { SEM_ETAPA } from "@/features/resultado/constantes";
import { textoDaLeitura } from "@/features/resultado/lido";
import { COLUNAS_COM_NOMES, type Ordem } from "../colunas";
import type { OpcoesContas } from "../queries";

type Comuns = { empresa?: string; obra?: string; unidade?: string; etapa?: string; q?: string; fornecedor?: string[]; referente?: string[]; ordem?: Ordem };

/**
 * Filtros das duas telas de contas. O que é próprio de cada uma (prazo, tipo, mês) vem em `children`. O que
 * foi escolhido no alto das colunas vai junto, escondido: mudar a obra ou o mês não desfaz o filtro da lista.
 */
export function FiltrosContas({ action, filtros: f, opcoes, children }: { action: string; filtros: Comuns; opcoes: OpcoesContas; children: React.ReactNode }) {
  const obra = opcoes.obras.find((o) => o.id === f.obra);
  const daEmpresa = f.empresa ? opcoes.obras.filter((o) => o.empresaId === f.empresa) : opcoes.obras;
  const leitura = obra ? textoDaLeitura(obra.erpLidoEm) : null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <FormFiltros action={action} rotulo="Filtros das contas">
        <SeletorDeObra obras={daEmpresa} valor={obra?.id} todas="Todas as obras" />
        {opcoes.empresas.length > 1 && !obra && (
          <FiltroSelect name="empresa" rotulo="Empresa" valor={f.empresa} opcoes={[{ value: "", label: "todas" }, ...opcoes.empresas.map((e) => ({ value: e.id, label: e.nome }))]} />
        )}
        {opcoes.unidades.length > 0 && (
          <FiltroSelect name="unidade" rotulo="Unidade" valor={f.unidade} opcoes={[{ value: "", label: "todas" }, ...opcoes.unidades.map((u) => ({ value: u.codigo, label: u.nome }))]} />
        )}
        {opcoes.etapas.length > 0 && (
          <FiltroSelect
            name="etapa"
            rotulo="Etapa"
            valor={f.etapa}
            opcoes={[{ value: "", label: "todas" }, ...opcoes.etapas.map((e) => ({ value: e.id, label: e.nome })), { value: SEM_ETAPA, label: "sem etapa" }]}
          />
        )}
        {children}
        <label className="relative flex h-8 items-center">
          <span className="sr-only">Buscar por fornecedor, documento ou item</span>
          <Search aria-hidden className="pointer-events-none absolute left-2.5 size-4 text-muted-foreground" />
          <input
            key={f.q ?? ""}
            type="search"
            name="q"
            defaultValue={f.q}
            placeholder="Fornecedor, documento ou item"
            className="h-full w-60 rounded-md border bg-background pr-2 pl-8 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
          />
        </label>
        {COLUNAS_COM_NOMES.flatMap((coluna) => f[coluna]?.map((nome) => <input key={`${coluna}:${nome}`} type="hidden" name={coluna} value={nome} />))}
        {f.ordem && <input type="hidden" name="ordem" value={f.ordem} />}
      </FormFiltros>
      {leitura && <span className="text-xs text-muted-foreground">{leitura}</span>}
    </div>
  );
}
