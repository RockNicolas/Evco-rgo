import Link from "next/link";
import { mesPorExtenso } from "@/features/dashboards/periodo";
import { type Soma, comprometido, passouDoOrcado, somarComOrcado } from "@/features/resultado/calculos";
import { formatDecimalBR } from "@/lib/money";
import { formatPct } from "@/lib/percent";
import { comParams } from "@/lib/url";
import { cn } from "@/lib/utils";
import { type ResultadoPrevisto, estaAtrasada } from "../calculos";
import type { ObraNoPainel } from "../queries";

const TH = "border-b px-2 pb-1.5 text-right text-xs font-medium whitespace-nowrap text-muted-foreground";
const TD = "px-2 py-2 text-right whitespace-nowrap tabular-nums";

const Falta = ({ children }: { children: string }) => <span className="font-normal text-muted-foreground">{children}</span>;

const custoNoFim = (obras: ObraNoPainel[]) => obras.reduce((s, o) => s + (o.resultado.custo ?? 0), 0);

type Linha = {
  /** As obras da linha: uma só ou, no total, todas. */
  obras: ObraNoPainel[];
  soma: Soma;
  resultado: ResultadoPrevisto;
  /** O que dizer quando não dá para prever o resultado. */
  semResultado: string;
};

/** Orçado, comprometido, pago, custo no fim e resultado: as mesmas colunas na obra e no total. */
function Valores({ obras, soma, resultado, semResultado }: Linha) {
  const negativo = resultado.resultado !== null && resultado.resultado < 0;
  // O vermelho compara só as obras que têm orçamento.
  const comOrcado = obras.filter((o) => o.soma.orcado > 0);
  const comparavel = somarComOrcado(obras.map((o) => o.soma));
  return (
    <>
      <td className={TD}>{soma.orcado > 0 ? formatDecimalBR(soma.orcado) : <Falta>sem orçado</Falta>}</td>
      <td className={cn(TD, passouDoOrcado(comparavel) && "text-destructive")}>{formatDecimalBR(comprometido(soma))}</td>
      <td className={TD}>{formatDecimalBR(soma.pago)}</td>
      <td className={cn(TD, custoNoFim(comOrcado) > comparavel.orcado && "text-destructive")}>{obras.some((o) => o.resultado.custo !== null) ? formatDecimalBR(custoNoFim(obras)) : ""}</td>
      <td className={cn(TD, "font-semibold", negativo && "text-destructive")}>{resultado.resultado === null ? <Falta>{semResultado}</Falta> : formatDecimalBR(resultado.resultado)}</td>
      <td className={cn(TD, "pr-0", negativo && "text-destructive")}>{resultado.bps === null ? "" : formatPct(resultado.bps, 1)}</td>
    </>
  );
}

/** Uma linha por obra, em reais com centavos. O nome abre o Painel da obra. */
export function TabelaDeObras({ obras, total, resultado, comEmpresa }: { obras: ObraNoPainel[]; total: Soma; resultado: ResultadoPrevisto; comEmpresa: boolean }) {
  return (
    <div className="-mx-4 overflow-x-auto px-4">
      <table className="w-full min-w-3xl border-collapse text-sm">
        <thead>
          <tr>
            <th scope="col" className={cn(TH, "pl-0 text-left")}>Obra</th>
            <th scope="col" className={TH}>Executado</th>
            <th scope="col" className={TH}>Previsto</th>
            <th scope="col" className={TH}>Orçado</th>
            <th scope="col" className={TH}>Comprometido</th>
            <th scope="col" className={TH}>Pago</th>
            <th scope="col" className={TH}>Custo no fim</th>
            <th scope="col" className={TH}>Resultado previsto</th>
            <th scope="col" className={cn(TH, "pr-0")}>% da receita</th>
          </tr>
        </thead>
        <tbody>
          {obras.map((o) => (
            <tr key={o.obra.id} className="border-b border-linha">
              <th scope="row" className="py-1.5 pr-2 text-left font-normal">
                <Link href={comParams("/painel-da-obra", { obra: o.obra.id })} className="rounded-sm font-semibold underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
                  {o.obra.nome}
                </Link>
                <span className="block text-xs text-muted-foreground">
                  {o.obra.codigo}
                  {comEmpresa && `, ${o.obra.empresaNome}`}
                </span>
              </th>
              <td className={cn(TD, estaAtrasada(o.fisico) && "text-destructive")} title={o.fisico ? `Medição de ${mesPorExtenso(o.fisico.mes)}` : undefined}>
                {o.fisico ? formatPct(o.fisico.executado, 0) : <Falta>sem medição</Falta>}
              </td>
              <td className={TD}>{o.fisico && o.fisico.previsto !== null ? formatPct(o.fisico.previsto, 0) : ""}</td>
              <Valores obras={[o]} soma={o.soma} resultado={o.resultado} semResultado={o.resultado.receita === null ? "sem receita" : "sem orçado"} />
            </tr>
          ))}
        </tbody>
        {obras.length > 1 && (
          <tfoot>
            <tr className="border-t-2 border-foreground font-semibold">
              <th scope="row" colSpan={3} className="py-2 text-left font-semibold">
                Total
              </th>
              <Valores obras={obras} soma={total} resultado={resultado} semResultado="sem previsão" />
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
