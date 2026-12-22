import { Legenda } from "@/components/painel/bloco";
import { type LinhaEtapa, comprometido, porNatureza, somar } from "@/features/resultado/calculos";
import { legendaDoOrcado, partesDaBarra } from "@/features/resultado/components/barra-do-orcado";
import { CUSTO_NATUREZA_LABEL } from "@/lib/domain";
import { formatBRL } from "@/lib/money";
import { formatPct } from "@/lib/percent";

/**
 * Direto, indireto e despesas: barras na mesma escala, para o tamanho comparar os três. Obra sem orçamento
 * não passou de nada: cada barra vale o que já foi assumido.
 */
export function CustoPorNatureza({ etapas, orcado }: { etapas: LinhaEtapa[]; orcado: number }) {
  const grupos = porNatureza(etapas).map(({ natureza, soma }) => {
    const valor = orcado > 0 ? soma.orcado : comprometido(soma);
    return { natureza, soma, valor, partes: partesDaBarra({ ...soma, orcado: valor }) };
  });
  const maior = Math.max(1, ...grupos.map((g) => Math.max(g.valor, comprometido(g.soma))));
  const legenda = legendaDoOrcado(somar(etapas)).filter(([cor]) => (cor === "acima" ? grupos.some((g) => g.partes.excesso > 0) : cor !== "aComprometer" || orcado > 0));
  return (
    <div className="flex flex-1 flex-col justify-between gap-4">
      <ul className="grid gap-4">
        {grupos.map(({ natureza, soma, valor, partes: p }) => {
          const barra = [
            ["bg-pago", p.pago],
            ["bg-a-pagar", p.comNota],
            ["bg-previsao", p.previsao],
            ["bg-pedidos", p.pedidos],
            ["bg-a-comprometer ring-1 ring-border ring-inset", Math.max(0, valor - p.pago - p.comNota - p.previsao - p.pedidos)],
            ["bg-alerta", p.excesso],
          ] as const;
          return (
            <li key={natureza} className="grid gap-1">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span>
                  <strong className="font-semibold">{CUSTO_NATUREZA_LABEL[natureza]}</strong>
                  {orcado > 0 && <span className="ml-2.5 text-muted-foreground">{soma.orcado > 0 ? `${formatPct(Math.round((soma.orcado / orcado) * 10_000), 1)} do orçado` : "sem orçado"}</span>}
                </span>
                <strong className="font-semibold tabular-nums" title={formatBRL(valor)}>
                  {formatBRL(valor)}
                </strong>
              </div>
              <div aria-hidden className="flex h-5 gap-px overflow-hidden rounded-full">
                {barra.map(([cor, parte]) => parte > 0 && <span key={cor} className={cor} style={{ width: `${(parte / maior) * 100}%` }} />)}
              </div>
              <span className="sr-only">
                Pago {formatBRL(soma.pago)}, a pagar {formatBRL(soma.aPagar)}
                {soma.pedidos > 0 && `, em pedidos e contratos ${formatBRL(soma.pedidos)}`}
              </span>
            </li>
          );
        })}
      </ul>
      <Legenda itens={legenda} />
    </div>
  );
}
