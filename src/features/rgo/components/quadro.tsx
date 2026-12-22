import { formatBRL } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { LinhaDoQuadro } from "../calculos";
import { type Unidade, textoDaMudanca, textoDoValor } from "../textos";

/** Um quadro do RGO: o mês anterior, o mês e quanto mudou. No primeiro mês da obra, só o mês. */
export function Quadro({ titulo, linhas, mes, anterior, unidade }: { titulo: string; linhas: LinhaDoQuadro[]; mes: string; anterior: string | null; unidade: Unidade }) {
  const cheio = (l: LinhaDoQuadro, v: number | null) => (l.tipo === "dinheiro" && v !== null ? formatBRL(v) : undefined);
  const cabecalho = "pb-1.5 pl-3 text-right font-normal whitespace-nowrap";
  const celula = "py-1.5 pl-3 text-right align-top whitespace-nowrap tabular-nums";
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="pb-1 text-left font-heading text-lg font-semibold">{titulo}</caption>
        <thead className="text-xs text-muted-foreground">
          <tr className="border-b border-foreground/70">
            <th scope="col" className="pb-1.5 text-left font-normal">
              {unidade.rotulo}
            </th>
            {anterior && (
              <th scope="col" className={cabecalho}>
                {anterior}
              </th>
            )}
            <th scope="col" className={cn(cabecalho, "font-semibold text-foreground")}>
              {mes}
            </th>
            {anterior && (
              <th scope="col" className={cabecalho}>
                No mês
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => (
            <tr key={l.chave} className={cn("border-b", l.total && "border-t-2 border-t-foreground/70 border-b-0 font-semibold")}>
              <th scope="row" className={cn("py-1.5 text-left align-top", l.total ? "font-semibold" : "font-normal")}>
                {l.rotulo}
                {l.nota && <span className="block text-xs font-normal text-muted-foreground">{l.nota}</span>}
              </th>
              {anterior && (
                <td className={cn(celula, "font-normal text-muted-foreground")} title={cheio(l, l.anterior)}>
                  {textoDoValor(l, l.anterior, unidade)}
                </td>
              )}
              <td className={cn(celula, "font-semibold", l.alerta && "text-destructive")} title={cheio(l, l.atual)}>
                {l.atual === null && l.falta ? <span className="font-normal text-muted-foreground">{l.falta}</span> : textoDoValor(l, l.atual, unidade)}
              </td>
              {anterior && (
                <td className={cn(celula, "font-normal")} title={cheio(l, l.noMes)}>
                  {textoDaMudanca(l, unidade)}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
