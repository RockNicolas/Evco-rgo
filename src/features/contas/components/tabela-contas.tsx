import type { ReactNode } from "react";
import { Marca } from "@/components/painel/bloco";
import { Vazio } from "@/components/vazio";
import { nomeDoDocumento } from "@/features/resultado/components/composicao";
import { formatDateBR } from "@/lib/dates";
import { LANCAMENTO_CLASSE_LABEL } from "@/lib/domain";
import { formatBRL } from "@/lib/money";
import type { Params } from "@/lib/url";
import { cn } from "@/lib/utils";
import { type ColunaComOrdem, type Intervalo, ORDEM_PADRAO, type Ordem, SEM_FORNECEDOR, type TelaDeContas } from "../colunas";
import type { Conta, ListaContas, NomesDasColunas } from "../queries";
import { ColunaDeData, ColunaDeNomes, ColunaDeValor, FiltrarNome } from "./filtros-da-lista";

/** "Concreto usinado e mais 2": o que pesa mais primeiro, sem esconder que há outros. */
const comOutros = (nome: string, outros: number) => (outros > 0 ? `${nome} e mais ${outros}` : nome);

type Props = {
  tela: TelaDeContas;
  lista: ListaContas;
  hoje: string;
  comObra: boolean;
  filtros: { fornecedor?: string[]; referente?: string[]; ordem?: Ordem };
  nomes: NomesDasColunas;
  /** As datas que a lista mostra e, se foram escolhidas na coluna, o que muda na URL para tirá-las. */
  datas: { intervalo: Intervalo; limpar?: Params };
  /** O que dizer quando nenhuma conta passa nos filtros. */
  vazio: ReactNode;
};

/**
 * Uma linha por documento, com os filtros no alto das colunas. Em "a pagar", mostra se tem nota e destaca o
 * que venceu. Sem nenhuma conta, o alto continua à vista: é por ele que se muda o filtro.
 */
export function TabelaContas({ tela, lista, hoje, comObra, filtros, nomes, datas, vazio }: Props) {
  const { contas, soma, total } = lista;
  const aPagar = tela === "a_pagar";
  const ordem = filtros.ordem ?? ORDEM_PADRAO[tela];
  const th = "border-b px-2 pb-1 text-left text-xs font-medium text-muted-foreground whitespace-nowrap";
  const td = "px-2 py-1.5";
  const sentido = (coluna: ColunaComOrdem) => (ordem === coluna ? "ascending" : ordem === `-${coluna}` ? "descending" : undefined);
  return (
    <>
      <div className="relative -mx-4 overflow-x-auto px-4">
        <table className="w-full min-w-3xl border-collapse text-sm">
          <thead>
            <tr>
              <th scope="col" aria-sort={sentido("data")} className={cn(th, "pl-0")}>
                <ColunaDeData rotulo={aPagar ? "Vencimento" : "Pago em"} tela={tela} ordem={ordem} campo={aPagar ? "prazo" : "mes"} {...datas} />
              </th>
              <th scope="col" aria-sort={sentido("fornecedor")} className={th}>
                <ColunaDeNomes rotulo="Fornecedor" plural={nomes.fornecedor.length === 1 ? "fornecedor" : "fornecedores"} tela={tela} ordem={ordem} coluna="fornecedor" nomes={nomes.fornecedor} escolhidos={filtros.fornecedor} />
              </th>
              <th scope="col" className={th}>Documento</th>
              {comObra && <th scope="col" className={th}>Obra</th>}
              <th scope="col" aria-sort={sentido("referente")} className={th}>
                <ColunaDeNomes rotulo="Referente a" plural={nomes.referente.length === 1 ? "item" : "itens"} tela={tela} ordem={ordem} coluna="referente" nomes={nomes.referente} escolhidos={filtros.referente} />
              </th>
              <th scope="col" className={th}>Etapa</th>
              {aPagar && <th scope="col" className={th}>Tipo</th>}
              <th scope="col" aria-sort={sentido("valor")} className={cn(th, "pr-0 text-right")}>
                <ColunaDeValor rotulo="Valor" tela={tela} ordem={ordem} />
              </th>
            </tr>
          </thead>
          <tbody>
            {contas.map((c) => (
              <Linha key={`${c.chave}-${c.obraId}-${c.data}-${c.isPrevisao}`} c={c} td={td} aPagar={aPagar} vencida={aPagar && c.data !== null && c.data < hoje} comObra={comObra} />
            ))}
          </tbody>
          {contas.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-foreground font-semibold">
                <th scope="row" colSpan={5 + Number(comObra) + Number(aPagar)} className="py-2 text-left font-semibold">
                  {total > contas.length ? `Total das ${quantasContas(total)}` : "Total"}
                </th>
                <td className="py-2 text-right whitespace-nowrap tabular-nums">{formatBRL(soma)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {contas.length === 0 ? (
        <Vazio>{vazio}</Vazio>
      ) : (
        filtros.referente && <p className="text-xs text-muted-foreground">Se a conta também tem outros itens, o valor mostrado é só o do que foi escolhido em Referente a.</p>
      )}
    </>
  );
}

function Linha({ c, td, aPagar, vencida, comObra }: { c: Conta; td: string; aPagar: boolean; vencida: boolean; comObra: boolean }) {
  const doc = nomeDoDocumento({ ...c, descricao: null });
  return (
    <tr className="border-b border-linha align-top">
      <td className={cn(td, "pl-0 whitespace-nowrap tabular-nums", vencida && "font-medium text-destructive")}>
        {c.data ? formatDateBR(c.data) : "Sem data"}
        {vencida && <span className="sr-only"> (vencida)</span>}
      </td>
      <td className={cn(td, "font-semibold")}>
        <FiltrarNome coluna="fornecedor" nome={c.contraparte ?? SEM_FORNECEDOR}>
          {c.contraparte ?? <span className="font-normal text-muted-foreground">Não informado</span>}
        </FiltrarNome>
      </td>
      <td className={td}>
        {doc.nome}
        {doc.detalhe && <span className="block text-xs whitespace-nowrap text-muted-foreground">{doc.detalhe}</span>}
      </td>
      {comObra && <td className={cn(td, "whitespace-nowrap")} title={c.obraNome}>{c.obraCodigo}</td>}
      <td className={td}>
        <FiltrarNome coluna="referente" nome={c.referente}>
          {comOutros(c.referente, c.outros)}
        </FiltrarNome>
        {c.classe !== "operacional" && <span className="block text-xs text-muted-foreground">{LANCAMENTO_CLASSE_LABEL[c.classe]}, fora do custo da obra</span>}
      </td>
      <td className={td}>{c.etapa ? comOutros(c.etapa, c.outrasEtapas) : <span className="text-muted-foreground">Sem etapa</span>}</td>
      {aPagar && (
        <td className={cn(td, "whitespace-nowrap")}>
          <span className="inline-flex items-center gap-1.5">
            <Marca cor={c.isPrevisao ? "previsao" : "aPagar"} />
            {c.isPrevisao ? "Previsão" : "Nota"}
          </span>
        </td>
      )}
      <td className={cn(td, "pr-0 text-right whitespace-nowrap tabular-nums")}>{formatBRL(c.valor)}</td>
    </tr>
  );
}

export const quantasContas = (n: number): string => `${n.toLocaleString("pt-BR")} ${n === 1 ? "conta" : "contas"}`;
