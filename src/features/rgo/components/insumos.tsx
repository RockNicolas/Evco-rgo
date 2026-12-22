import { FUNDO, Legenda } from "@/components/painel/bloco";
import { PARTE_DO_ORCADO } from "@/features/resultado/components/barra-do-orcado";
import { formatBRL } from "@/lib/money";
import { cn } from "@/lib/utils";
import { type BarraDeInsumo, PARTES_DO_INSUMO, maiorBarra } from "../calculos";
import type { Unidade } from "../textos";

/** O comprometido por tipo de insumo, na mesma escala: o tamanho das barras se compara. */
export function Insumos({ barras, unidade }: { barras: BarraDeInsumo[]; unidade: Unidade }) {
  if (barras.length === 0) return <p className="text-sm text-muted-foreground">Nada pago, a pagar nem comprado até o fim do mês.</p>;
  const maior = maiorBarra(barras);
  const usadas = PARTES_DO_INSUMO.filter(([, parte]) => barras.some((b) => b[parte] > 0));
  return (
    <div className="grid gap-2.5">
      <ul className="grid gap-2.5">
        {barras.map((b) => (
          <li key={b.chave} className="grid gap-1 text-sm">
            <span className="flex items-baseline justify-between gap-3">
              {b.nome}
              <span className="font-semibold tabular-nums" title={formatBRL(b.valor)}>
                {unidade.texto(b.valor)}
              </span>
            </span>
            <span aria-hidden className="flex h-3 gap-px overflow-hidden rounded-full">
              {PARTES_DO_INSUMO.map(([cor, parte]) => b[parte] > 0 && <span key={parte} className={FUNDO[cor]} style={{ width: `${(b[parte] / maior) * 100}%` }} />)}
            </span>
          </li>
        ))}
      </ul>
      <Legenda itens={usadas.map(([cor]) => [cor, PARTE_DO_ORCADO[cor]])} className={cn(usadas.length === 0 && "hidden")} />
    </div>
  );
}
