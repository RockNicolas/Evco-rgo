import type { ReactNode } from "react";
import { comprometido, somar } from "@/features/resultado/calculos";
import { formatBRL, formatBRLCurto } from "@/lib/money";
import { formatPct } from "@/lib/percent";
import { cn } from "@/lib/utils";
import { resultadoPrevisto } from "../calculos";
import type { DadosDaObra } from "../queries";

function Parcela({ rotulo, valor, detalhe, alerta, sinal }: { rotulo: string; valor: string; detalhe?: ReactNode; alerta?: boolean; sinal?: string }) {
  return (
    <div className="flex items-center gap-4">
      {sinal && (
        <span aria-hidden className="font-heading text-2xl text-muted-foreground">
          {sinal}
        </span>
      )}
      <div>
        <dt className="text-sm text-muted-foreground">{rotulo}</dt>
        <dd>
          <span className={cn("block font-heading text-2xl leading-tight font-semibold whitespace-nowrap tabular-nums", alerta && "text-destructive")}>{valor}</span>
          {detalhe && <span className="block text-xs text-muted-foreground">{detalhe}</span>}
        </dd>
      </div>
    </div>
  );
}

/** Receita − custo previsto no fim = resultado previsto: a conta que o painel inteiro explica. */
export function Resultado({ d }: { d: DadosDaObra }) {
  const { contratada, recebida } = d.receita;
  const { receita, custo, resultado, bps } = resultadoPrevisto(d.receita, d.etapas, d.obra.status);
  const total = somar(d.etapas);
  const gasto = comprometido(total);
  const terminada = d.obra.status === "concluida" && custo === gasto;
  const falta = [receita === null && "a receita", custo === null && "o orçamento"].filter(Boolean);
  return (
    <dl aria-label="Resultado previsto da obra" className="flex flex-wrap items-start gap-x-6 gap-y-3 rounded-md border bg-card px-4 py-3">
      {receita === null ? (
        <Parcela rotulo="Receita contratada" valor="Não informada" detalhe="Falta no cadastro da obra" />
      ) : (
        <Parcela rotulo={contratada === null ? "Receita prevista" : "Receita contratada"} valor={formatBRLCurto(receita)} detalhe={contratada === null ? "Recebido mais a receber" : `Recebido: ${formatBRLCurto(recebida)}`} />
      )}
      {custo === null ? (
        <Parcela sinal="−" rotulo="Custo previsto no fim" valor="Sem orçado" detalhe={`Assumido até agora: ${formatBRLCurto(gasto)}`} />
      ) : (
        <Parcela
          sinal="−"
          rotulo={terminada ? "Custo da obra" : "Custo previsto no fim"}
          valor={formatBRLCurto(custo)}
          detalhe={terminada ? `Obra concluída: o que foi pago e o que falta pagar${total.pedidos > 0 ? ", com pedidos e contratos em aberto" : ""}` : "Em cada etapa, o maior entre orçado e comprometido"}
        />
      )}
      {resultado === null ? (
        <Parcela sinal="=" rotulo="Resultado previsto" valor="Sem previsão" detalhe={`${falta.length > 1 ? "Faltam" : "Falta"} ${falta.join(" e ")} da obra`} />
      ) : (
        <Parcela sinal="=" rotulo={terminada ? "Resultado da obra" : "Resultado previsto"} valor={formatBRLCurto(resultado)} detalhe={formatBRL(resultado)} alerta={resultado < 0} />
      )}
      {bps !== null && (
        <div className="sm:ml-auto sm:border-l sm:border-linha sm:pl-6">
          <Parcela rotulo="Da receita" valor={formatPct(bps, 1)} alerta={bps < 0} />
        </div>
      )}
    </dl>
  );
}
