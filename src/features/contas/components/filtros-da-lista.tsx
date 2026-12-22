"use client";

import { ArrowDown, ArrowUp, ListFilter, Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, createContext, useContext, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { buscaPorPalavras } from "@/lib/busca";
import { formatBRL } from "@/lib/money";
import { type Params, comParams } from "@/lib/url";
import { cn } from "@/lib/utils";
import { type ColunaComNomes, type ColunaComOrdem, type FiltroDaLista, type Intervalo, MAX_NOMES, MAX_NOMES_NA_LISTA, type NomeDaColuna, ORDEM_PADRAO, type Ordem, type TelaDeContas, intervaloNaUrl, nomeNaTela } from "../colunas";

/** O nome da linha filtra a lista por ele. O alto da coluna continua sendo o lugar de escolher vários. */
export function FiltrarNome({ coluna, nome, children }: { coluna: ColunaComNomes; nome: string; children: ReactNode }) {
  const { aplicar } = useContext(Lista);
  return (
    <button
      type="button"
      onClick={() => aplicar({ [coluna]: [nome], pagina: undefined })}
      aria-label={`Filtrar por ${nomeNaTela(nome)}`}
      className="max-w-full rounded-sm text-left underline-offset-2 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {children}
    </button>
  );
}

/** Acima disto o servidor recusa o endereço, que também vai no cabeçalho da visita seguinte. */
const MAX_URL = 6_000;

type Acoes = { endereco: (mudanca: Params) => string; aplicar: (mudanca: Params) => void };
const Lista = createContext<Acoes>({ endereco: () => "", aplicar: () => {} });

/** A lista e os filtros dela. Ao escolher, só esta parte esmaece até a nova chegar: o resto da tela não muda. */
export function AreaDaLista({ rota, params, children }: { rota: string; params: Params; children: ReactNode }) {
  const router = useRouter();
  const [carregando, iniciar] = useTransition();
  const endereco = (mudanca: Params) => comParams(rota, { ...params, ...mudanca });
  const aplicar = (mudanca: Params) => iniciar(() => router.push(endereco(mudanca), { scroll: false }));
  return (
    <Lista value={{ endereco, aplicar }}>
      <div aria-busy={carregando} className={cn("flex min-w-0 flex-col gap-3 transition-opacity", carregando && "pointer-events-none opacity-60")}>
        {children}
      </div>
    </Lista>
  );
}

/** O que está filtrado no alto das colunas, cada um com o seu X. */
export function FiltrosLigados({ filtros }: { filtros: FiltroDaLista[] }) {
  const { aplicar } = useContext(Lista);
  if (filtros.length === 0) return null;
  return (
    <ul aria-label="Filtros da lista" className="flex flex-wrap items-center gap-2 text-sm">
      {filtros.map((f) => (
        <li key={f.coluna} className="flex max-w-full items-center gap-1 rounded-full bg-accent py-0.5 pr-0.5 pl-3">
          <span className="min-w-0 truncate" title={f.escolha}>
            {f.coluna}: <strong className="font-semibold">{f.escolha}</strong>
          </span>
          <button
            type="button"
            onClick={() => aplicar(f.sem)}
            aria-label={`Tirar o filtro de ${f.coluna}`}
            className="grid size-6 shrink-0 place-items-center rounded-full outline-none hover:bg-foreground/10 focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <X aria-hidden className="size-3.5" />
          </button>
        </li>
      ))}
      {filtros.length > 1 && (
        <li>
          <Button variant="link" size="sm" onClick={() => aplicar(Object.assign({}, ...filtros.map((f) => f.sem)))}>
            Limpar filtros
          </Button>
        </li>
      )}
    </ul>
  );
}

const ORDENS: Record<ColunaComOrdem, [Ordem, string][]> = {
  data: [["data", "Mais antigas primeiro"], ["-data", "Mais novas primeiro"]],
  fornecedor: [["fornecedor", "De A a Z"], ["-fornecedor", "De Z a A"]],
  referente: [["referente", "De A a Z"], ["-referente", "De Z a A"]],
  valor: [["-valor", "Maiores primeiro"], ["valor", "Menores primeiro"]],
};

type DaColuna = { rotulo: string; tela: TelaDeContas; ordem: Ordem };

/** Título de coluna que abre o menu dela. A seta diz a ordem da lista; o funil, que dá para filtrar. */
function Coluna({ rotulo, tela, ordem, coluna, filtrada, foco, children }: DaColuna & { coluna: ColunaComOrdem; filtrada?: boolean; foco?: React.RefObject<HTMLInputElement | null>; children?: (fechar: () => void) => ReactNode }) {
  const { aplicar } = useContext(Lista);
  const [aberto, setAberto] = useState(false);
  const fechar = () => setAberto(false);
  const ordenada = ordem.replace("-", "") === coluna;
  const Seta = ordem.startsWith("-") ? ArrowDown : ArrowUp;
  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger
        className={cn(
          "-mx-1.5 inline-flex items-center gap-1 rounded-md px-1.5 py-1 font-medium outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-expanded:bg-muted aria-expanded:text-foreground",
          filtrada && "bg-accent font-semibold text-foreground hover:bg-accent aria-expanded:bg-accent",
        )}
      >
        {rotulo}
        {ordenada && <Seta aria-hidden className="size-3.5" />}
        {(children || !ordenada) && (children ? <ListFilter aria-hidden className="size-3.5" /> : <ArrowDown aria-hidden className="size-3.5 opacity-50" />)}
        {filtrada && <span className="sr-only"> (filtrada)</span>}
      </PopoverTrigger>
      <PopoverContent
        align={coluna === "valor" ? "end" : "start"}
        side="bottom"
        collisionPadding={12}
        aria-label={`${children ? "Ordenar e filtrar" : "Ordenar"} por ${rotulo}`}
        className="max-h-(--radix-popover-content-available-height) w-[min(23rem,calc(100vw-1.5rem))] gap-3 rounded-xl p-3"
        onOpenAutoFocus={(e) => {
          // No celular, focar a busca abriria o teclado por cima da lista.
          if (!foco || !window.matchMedia("(pointer: fine)").matches) return;
          e.preventDefault();
          foco.current?.focus();
        }}
      >
        <div role="group" aria-label="Ordem" className="grid grid-cols-2 gap-1.5">
          {ORDENS[coluna].map(([valor, texto]) => (
            <Button
              key={valor}
              variant="outline"
              size="sm"
              aria-pressed={ordem === valor}
              className="aria-pressed:border-ring aria-pressed:bg-accent"
              onClick={() => {
                aplicar({ ordem: valor === ORDEM_PADRAO[tela] ? undefined : valor });
                fechar();
              }}
            >
              {valor.startsWith("-") ? <ArrowDown /> : <ArrowUp />}
              {texto}
            </Button>
          ))}
        </div>
        {children?.(fechar)}
      </PopoverContent>
    </Popover>
  );
}

export const ColunaDeValor = (props: DaColuna) => <Coluna {...props} coluna="valor" />;

/** Vencimento ou data do pagamento. As datas já vêm com o que a lista mostra agora. */
export function ColunaDeData({ campo, intervalo, limpar, ...props }: DaColuna & { campo: "prazo" | "mes"; intervalo: Intervalo; limpar?: Params }) {
  return (
    <Coluna {...props} coluna="data" filtrada={limpar !== undefined}>
      {(fechar) => <Datas campo={campo} intervalo={intervalo} limpar={limpar} fechar={fechar} />}
    </Coluna>
  );
}

function Datas({ campo, intervalo, limpar, fechar }: { campo: string; intervalo: Intervalo; limpar?: Params; fechar: () => void }) {
  const { aplicar } = useContext(Lista);
  const [de, setDe] = useState(intervalo.de ?? "");
  const [ate, setAte] = useState(intervalo.ate ?? "");
  const igual = de === (intervalo.de ?? "") && ate === (intervalo.ate ?? "");
  return (
    <form
      className="grid gap-3 border-t border-linha pt-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!igual) aplicar({ [campo]: intervaloNaUrl({ de, ate }) });
        fechar();
      }}
    >
      <div className="grid grid-cols-2 gap-1.5">
        {([["De", de, setDe], ["Até", ate, setAte]] as const).map(([rotulo, valor, mudar]) => (
          <label key={rotulo} className="grid gap-1 text-xs font-medium text-muted-foreground">
            {rotulo}
            <Input type="date" value={valor} onChange={(e) => mudar(e.target.value)} className="text-foreground" />
          </label>
        ))}
      </div>
      <Rodape limpar={limpar} fechar={fechar}>
        <Button type="submit" size="sm" disabled={igual}>
          {de || ate ? "Filtrar" : "Mostrar todas as datas"}
        </Button>
      </Rodape>
    </form>
  );
}

function Rodape({ limpar, fechar, children }: { limpar?: Params; fechar: () => void; children: ReactNode }) {
  const { aplicar } = useContext(Lista);
  return (
    <div className="flex items-center justify-end gap-2">
      {limpar && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="mr-auto"
          onClick={() => {
            aplicar(limpar);
            fechar();
          }}
        >
          Limpar filtro
        </Button>
      )}
      {children}
    </div>
  );
}

/** Fornecedor ou "Referente a": os nomes que a lista tem, com quanto cada um soma. */
export function ColunaDeNomes({ coluna, plural, nomes, escolhidos = [], ...props }: DaColuna & { coluna: ColunaComNomes; plural: string; nomes: NomeDaColuna[]; escolhidos?: string[] }) {
  const busca = useRef<HTMLInputElement>(null);
  return (
    <Coluna {...props} coluna={coluna} filtrada={escolhidos.length > 0} foco={busca}>
      {(fechar) => <Nomes coluna={coluna} rotulo={props.rotulo} plural={plural} nomes={nomes} escolhidos={escolhidos} campo={busca} fechar={fechar} />}
    </Coluna>
  );
}

function Nomes({ coluna, rotulo, plural, nomes, escolhidos, campo, fechar }: { coluna: ColunaComNomes; rotulo: string; plural: string; nomes: NomeDaColuna[]; escolhidos: string[]; campo: React.RefObject<HTMLInputElement | null>; fechar: () => void }) {
  const { aplicar, endereco } = useContext(Lista);
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(() => new Set(escolhidos));
  const [busca, setBusca] = useState("");

  const casa = buscaPorPalavras(busca);
  const procurando = busca.trim() !== "";
  const achados = nomes.filter((n) => casa(nomeNaTela(n.nome)));
  const todosMarcados = achados.length > 0 && achados.every((n) => marcados.has(n.nome));
  const marcar = (quais: string[], sim: boolean) =>
    setMarcados((antes) => {
      const depois = new Set(antes);
      for (const nome of quais) if (sim) depois.add(nome);
      else depois.delete(nome);
      return depois;
    });

  // Quem só digitou e apertou Enter quer o que a busca achou.
  const escolha = marcados.size > 0 ? [...marcados] : procurando ? achados.map((n) => n.nome) : [];
  const tudo = escolha.length === 0 || escolha.length === nomes.length;
  const mudanca = { [coluna]: tudo ? undefined : escolha };
  const demais = !tudo && (escolha.length > MAX_NOMES || endereco(mudanca).length > MAX_URL);
  const semNada = procurando && marcados.size === 0 && achados.length === 0;
  const parado = demais || semNada || (tudo && escolhidos.length === 0);
  const filtrar = () => {
    if (parado) return;
    aplicar(mudanca);
    fechar();
  };

  return (
    <div className="flex min-h-0 flex-col gap-2.5 border-t border-linha pt-3">
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          ref={campo}
          type="search"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") filtrar();
          }}
          placeholder="Digite parte do nome"
          aria-label={`Procurar em ${rotulo}`}
          className="pl-8"
        />
      </div>
      <div className="flex items-baseline justify-between gap-3 text-xs text-muted-foreground">
        <span aria-live="polite">{procurando ? `${achados.length} de ${nomes.length}` : `${nomes.length} ${plural}`}</span>
        {achados.length > 1 && (
          <button
            type="button"
            className="rounded-sm font-medium text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
            onClick={() => marcar(achados.map((n) => n.nome), !todosMarcados)}
          >
            {todosMarcados ? "Desmarcar" : "Marcar"} {procurando ? "os encontrados" : "todos"}
          </button>
        )}
      </div>
      <ul className="relative -mx-1 max-h-72 min-h-16 overflow-y-auto">
        {achados.map((n) => (
          <li key={n.nome}>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg px-2 py-1.5 hover:bg-muted has-data-[state=checked]:bg-accent">
              <Checkbox checked={marcados.has(n.nome)} onCheckedChange={(sim) => marcar([n.nome], sim === true)} className="mt-0.5" />
              <span className="min-w-0 flex-1 break-words">{nomeNaTela(n.nome)}</span>
              <span className="mt-px text-xs whitespace-nowrap text-muted-foreground tabular-nums">{formatBRL(n.valor)}</span>
            </label>
          </li>
        ))}
        {achados.length === 0 && <li className="px-2 py-1.5 text-muted-foreground">{procurando ? "Nenhum nome com esse texto." : "Nada para escolher aqui."}</li>}
      </ul>
      {nomes.length === MAX_NOMES_NA_LISTA && <p className="text-xs text-muted-foreground">Aqui estão os {MAX_NOMES_NA_LISTA} que mais somam. Os outros, procure na busca do alto da tela.</p>}
      {demais && (
        <p role="status" className="text-xs text-destructive">
          São nomes demais para um filtro só. Escolha menos.
        </p>
      )}
      <Rodape limpar={escolhidos.length > 0 ? { [coluna]: undefined } : undefined} fechar={fechar}>
        <Button type="button" size="sm" disabled={parado} onClick={filtrar}>
          {tudo ? (escolhidos.length > 0 ? "Mostrar todos" : "Filtrar") : marcados.size > 0 ? `Filtrar (${marcados.size})` : achados.length === 1 ? "Filtrar o encontrado" : `Filtrar os ${achados.length} encontrados`}
        </Button>
      </Rodape>
    </div>
  );
}
