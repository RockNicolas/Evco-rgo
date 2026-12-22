import type { ReactNode } from "react";
import { type Cor, FUNDO, Marca } from "@/components/painel/bloco";
import { formatBRL } from "@/lib/money";
import type { ContaDasCompras } from "../calculos";

type Motivo = { campo: "previsto" | "adiantado" | "noContrato" | "naoAutorizado"; cor: Cor; rotulo: string; detalhe?: ReactNode };

/** Por que uma parte do que falta não soma aqui, na ordem em que aparece na barra. */
const motivos = (c: ContaDasCompras, titulo: string | null): Motivo[] => [
  {
    campo: "previsto",
    cor: "previsao",
    rotulo: `Já previsto no contas a pagar${titulo ? `, título ${titulo}` : ""}`,
    detalhe: c.duvida > 0 ? `${c.duvida === c.previsto ? "Sem" : `${formatBRL(c.duvida)} sem`} certeza de que é a mesma compra` : undefined,
  },
  { campo: "adiantado", cor: "pago", rotulo: "Adiantamento ao fornecedor" },
  { campo: "noContrato", cor: "fora", rotulo: "Pedido descontado do contrato", detalhe: "Faturamento direto: o valor já está no que falta do contrato" },
  { campo: "naoAutorizado", cor: "aComprometer", rotulo: "Ainda sem autorização" },
];

/**
 * Do que falta entregar ou medir ao que entra no comprometido, linha a linha. A mesma conta do bloco da tela e de
 * cada pedido ou contrato aberto.
 */
export function ContaDoComprometido({ conta: c, falta, titulo = null, comBarra = false }: { conta: ContaDasCompras; falta: string; titulo?: string | null; comBarra?: boolean }) {
  const presentes = motivos(c, titulo).filter((m) => c[m.campo] > 0);
  const largura = (v: number) => ({ width: `${(v / c.falta) * 100}%` });
  const valor = "text-right whitespace-nowrap tabular-nums";
  return (
    <div className="grid gap-3">
      {comBarra && c.falta > 0 && (
        <div aria-hidden className="flex h-4 gap-px overflow-hidden rounded-full">
          {c.entra > 0 && <div className={FUNDO.pedidos} style={largura(c.entra)} />}
          {presentes.map((m) => (
            <div key={m.campo} className={FUNDO[m.cor]} style={largura(c[m.campo])} />
          ))}
        </div>
      )}
      <dl className="grid text-sm">
        <div className="flex justify-between gap-4 border-b border-linha pb-1.5">
          <dt>{falta}</dt>
          <dd className={valor}>{formatBRL(c.falta)}</dd>
        </div>
        {presentes.map((m) => (
          <div key={m.campo} className="flex justify-between gap-4 border-b border-linha py-1.5">
            <dt className="flex gap-2">
              <Marca cor={m.cor} className="mt-1" />
              <span>
                {m.rotulo}
                {m.detalhe && <span className="block text-xs text-muted-foreground">{m.detalhe}</span>}
              </span>
            </dt>
            <dd className={valor}>{formatBRL(-c[m.campo])}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-4 pt-1.5 font-semibold">
          <dt className="flex items-center gap-2">
            <Marca cor="pedidos" />
            Entra no comprometido
          </dt>
          <dd className={valor}>{formatBRL(c.entra)}</dd>
        </div>
      </dl>
    </div>
  );
}
