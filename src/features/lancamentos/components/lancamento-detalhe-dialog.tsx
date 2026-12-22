"use client";

import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatDateBR } from "@/lib/dates";
import { LANCAMENTO_CLASSE_LABEL, LANCAMENTO_SITUACAO_LABEL, LANCAMENTO_TIPO_LABEL, ORIGEM_LABEL } from "@/lib/domain";
import { formatBRL } from "@/lib/money";
import { formatPct } from "@/lib/percent";
import type { LancamentoRow } from "../service";

const MODULO: Record<string, string> = {
  AC: "Compras",
  ME: "Contratos e medições",
  CP: "Contas a pagar",
  CR: "Contas a receber",
};

const data = (d: string | null) => (d ? formatDateBR(d) : "—");
const texto = (v: string | null | undefined) => (v && v.trim() !== "" ? v : "—");

function Campo({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-0.5">
      <dt className="text-xs text-muted-foreground">{rotulo}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

/** Ficha do lançamento: o que a lista resume e o que só aparece ao abrir a linha. */
export function LancamentoDetalheDialog({ lancamento, open, onOpenChange }: { lancamento: LancamentoRow | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  if (!lancamento) return null;
  const l = lancamento;
  const titulo = l.contraparte || l.categoriaNome;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription>
            {LANCAMENTO_TIPO_LABEL[l.tipo]} · {formatBRL(l.valorCentavos)} · {LANCAMENTO_SITUACAO_LABEL[l.situacao]}
            {l.isPrevisao ? " (previsão)" : ""}
          </DialogDescription>
        </DialogHeader>

        <dl className="grid gap-3 sm:grid-cols-2">
          <Campo rotulo="Valor">{formatBRL(l.valorCentavos)}</Campo>
          <Campo rotulo="Tipo">
            <Badge variant={l.tipo === "receita" ? "default" : "secondary"}>{LANCAMENTO_TIPO_LABEL[l.tipo]}</Badge>
            {l.classe !== "operacional" && (
              <Badge variant="outline" className="ml-1">
                {LANCAMENTO_CLASSE_LABEL[l.classe]}
              </Badge>
            )}
          </Campo>
          <Campo rotulo="Categoria">{l.categoriaNome}</Campo>
          <Campo rotulo="Etapa">{texto(l.etapaLabel)}</Campo>
          <Campo rotulo="Fornecedor / cliente">{texto(l.contraparte)}</Campo>
          <Campo rotulo="Documento">{texto(l.documento)}</Campo>
          <Campo rotulo="Competência">{data(l.dataCompetencia)}</Campo>
          <Campo rotulo="Vencimento">{data(l.dataVencimento)}</Campo>
          <Campo rotulo="Pagamento">{data(l.dataLiquidacao)}</Campo>
          <Campo rotulo="Situação">
            {LANCAMENTO_SITUACAO_LABEL[l.situacao]}
            {l.isPrevisao ? " · previsão, sem nota" : ""}
          </Campo>
          <Campo rotulo="Origem">{ORIGEM_LABEL[l.origem]}</Campo>
          <Campo rotulo="Caixa">{l.movimentaCaixa ? "Movimenta o caixa" : "Quitado sem movimento de caixa"}</Campo>
          {(l.titulo || l.parcela) && (
            <Campo rotulo="Título / parcela">
              {texto(l.titulo)}
              {l.parcela ? ` / ${l.parcela}` : ""}
            </Campo>
          )}
          {l.tipoBaixa && <Campo rotulo="Tipo da baixa">{l.tipoBaixa}</Campo>}
          {l.moduloOrigem && <Campo rotulo="Módulo do ERP">{MODULO[l.moduloOrigem] ?? l.moduloOrigem}</Campo>}
          <Campo rotulo="Descrição">{texto(l.descricao)}</Campo>
        </dl>

        <section className="grid gap-2">
          <h3 className="text-sm font-medium">Apropriação no orçamento</h3>
          {l.apropriacoes.length === 0 ? (
            <p className="text-sm text-muted-foreground">Este lançamento não foi dividido por item do orçamento.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="py-1.5 text-left font-normal">Unidade</th>
                  <th className="py-1.5 text-left font-normal">Item</th>
                  <th className="py-1.5 text-right font-normal">%</th>
                  <th className="py-1.5 text-right font-normal">Valor</th>
                </tr>
              </thead>
              <tbody>
                {l.apropriacoes.map((a) => (
                  <tr key={`${a.unidadeCodigo}:${a.itemCodigo}`} className="border-b last:border-0">
                    <td className="py-1.5">{a.unidadeNome || a.unidadeCodigo || "—"}</td>
                    <td className="py-1.5">{a.itemNome || a.itemCodigo || "—"}</td>
                    <td className="py-1.5 text-right tabular-nums">{a.percentualBps == null ? "—" : formatPct(a.percentualBps, 1)}</td>
                    <td className="py-1.5 text-right tabular-nums">{formatBRL(a.valorCentavos)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </DialogContent>
    </Dialog>
  );
}
