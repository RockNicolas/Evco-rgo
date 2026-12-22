import { Marca } from "@/components/painel/bloco";
import { nomeDoDocumento } from "@/features/resultado/components/composicao";
import { formatDateBR } from "@/lib/dates";
import { LANCAMENTO_CLASSE_LABEL } from "@/lib/domain";
import { formatBRL } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { Conta } from "../queries";

/** "Concreto usinado e mais 2": o que pesa mais primeiro, sem esconder que há outros. */
const comOutros = (nome: string, outros: number) => (outros > 0 ? `${nome} e mais ${outros}` : nome);

/** Uma linha por documento. Em "a pagar", mostra se tem nota e destaca o que venceu. */
export function TabelaContas({ contas, tela, hoje, comObra, soma, total }: { contas: Conta[]; tela: "a_pagar" | "pagas"; hoje: string; comObra: boolean; soma: number; total: number }) {
  const th = "border-b px-2 pb-1.5 text-left text-xs font-medium text-muted-foreground whitespace-nowrap";
  const td = "px-2 py-1.5";
  const colunas = 5 + Number(comObra) + Number(tela === "a_pagar");
  return (
    <div className="-mx-4 overflow-x-auto px-4">
      <table className="w-full min-w-3xl border-collapse text-sm">
        <thead>
          <tr>
            <th scope="col" className={cn(th, "pl-0")}>{tela === "a_pagar" ? "Vencimento" : "Pago em"}</th>
            <th scope="col" className={th}>Fornecedor</th>
            <th scope="col" className={th}>Documento</th>
            {comObra && <th scope="col" className={th}>Obra</th>}
            <th scope="col" className={th}>Referente a</th>
            <th scope="col" className={th}>Etapa</th>
            {tela === "a_pagar" && <th scope="col" className={th}>Tipo</th>}
            <th scope="col" className={cn(th, "pr-0 text-right")}>Valor</th>
          </tr>
        </thead>
        <tbody>
          {contas.map((c) => {
            const vencida = tela === "a_pagar" && c.data !== null && c.data < hoje;
            const doc = nomeDoDocumento({ ...c, descricao: null });
            return (
              <tr key={`${c.chave}-${c.obraId}-${c.data}-${c.isPrevisao}`} className="border-b border-linha align-top">
                <td className={cn(td, "pl-0 whitespace-nowrap tabular-nums", vencida && "font-medium text-destructive")}>
                  {c.data ? formatDateBR(c.data) : "Sem data"}
                  {vencida && <span className="sr-only"> (vencida)</span>}
                </td>
                <td className={cn(td, "font-semibold")}>{c.contraparte ?? <span className="font-normal text-muted-foreground">Não informado</span>}</td>
                <td className={td}>
                  {doc.nome}
                  {doc.detalhe && <span className="block text-xs whitespace-nowrap text-muted-foreground">{doc.detalhe}</span>}
                </td>
                {comObra && <td className={cn(td, "whitespace-nowrap")} title={c.obraNome}>{c.obraCodigo}</td>}
                <td className={td}>
                  {comOutros(c.referente, c.outros)}
                  {c.classe !== "operacional" && <span className="block text-xs text-muted-foreground">{LANCAMENTO_CLASSE_LABEL[c.classe]}, fora do custo da obra</span>}
                </td>
                <td className={td}>{c.etapa ? comOutros(c.etapa, c.outrasEtapas) : <span className="text-muted-foreground">Sem etapa</span>}</td>
                {tela === "a_pagar" && (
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
          })}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-foreground font-semibold">
            <th scope="row" colSpan={colunas} className="py-2 text-left font-semibold">
              {total > contas.length ? `Total das ${quantasContas(total)}` : "Total"}
            </th>
            <td className="py-2 text-right whitespace-nowrap tabular-nums">{formatBRL(soma)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export const quantasContas = (n: number): string => `${n.toLocaleString("pt-BR")} ${n === 1 ? "conta" : "contas"}`;
