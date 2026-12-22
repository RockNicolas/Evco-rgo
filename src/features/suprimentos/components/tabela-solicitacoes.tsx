import { COMPRA_SITUACAO_LABEL } from "@/lib/domain";
import { formatDecimalBR } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { DadosDeSuprimentos } from "../queries";

const TH = "border-b px-2 pb-1.5 text-xs font-medium whitespace-nowrap text-muted-foreground";
const quantidade = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });

/** O que a obra pediu e ainda não virou pedido de compra. */
export function TabelaDeSolicitacoes({ s }: { s: DadosDeSuprimentos["solicitacoes"] }) {
  return (
    <div className="-mx-4 overflow-x-auto px-4">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr>
            <th scope="col" className={cn(TH, "pl-0 text-left")}>Número</th>
            <th scope="col" className={cn(TH, "text-left")}>Material</th>
            <th scope="col" className={cn(TH, "text-left")}>Situação</th>
            <th scope="col" className={cn(TH, "pr-0 text-right")}>Estimado</th>
          </tr>
        </thead>
        <tbody>
          {s.linhas.map((i) => (
            <tr key={i.id} className="border-b border-linha align-top">
              <th scope="row" className="py-1.5 pr-2 text-left font-normal whitespace-nowrap">{i.numero}</th>
              <td className="px-2 py-1.5">
                <span className="font-semibold">{i.descricao}</span>
                {i.quantidade !== null && <span className="block text-xs text-muted-foreground">{[quantidade.format(i.quantidade), i.unidadeMedida].filter(Boolean).join(" ")}</span>}
              </td>
              <td className="px-2 py-1.5 whitespace-nowrap">{COMPRA_SITUACAO_LABEL[i.situacao].replace(/o$/, "a")}</td>
              <td className="py-1.5 pl-2 text-right whitespace-nowrap tabular-nums">{i.estimado === null ? <span className="text-xs text-muted-foreground">sem estimativa</span> : formatDecimalBR(i.estimado)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-foreground font-semibold">
            <th scope="row" colSpan={3} className="py-2 text-left font-semibold">
              Total{s.total > s.linhas.length && ` (${s.total})`}
            </th>
            <td className="py-2 pl-2 text-right whitespace-nowrap tabular-nums">{formatDecimalBR(s.estimado)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
