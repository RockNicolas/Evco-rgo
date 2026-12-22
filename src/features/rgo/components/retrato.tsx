import Link from "next/link";
import { Numeros } from "@/components/painel/bloco";
import { comprometido, passouDoOrcado, somar } from "@/features/resultado/calculos";
import { formatBRL, formatDecimalBR } from "@/lib/money";
import { formatPct } from "@/lib/percent";
import { comParams } from "@/lib/url";
import { orcadoPorEtapa } from "../calculos";
import { type Foto, fotoCompleta } from "../foto";
import { numerosDoRetrato, textoDoPrazo } from "../textos";

/** Cabeçalho da decisão: prazo, receita, custo, resultado, orçado × comprometido, apropriação e suprimentos. */
export function RetratoDaObra({ foto, obraId }: { foto: Foto; obraId: string }) {
  const prazo = textoDoPrazo(foto);
  const etapas = orcadoPorEtapa(foto);
  const total = somar(foto.etapas);
  const apropriacao = foto.apropriacao;
  const suprimentos = foto.suprimentos;

  return (
    <div className="grid gap-5">
      {fotoCompleta(foto) && (
        <>
          {prazo && <p className="text-sm text-muted-foreground">{prazo}</p>}
          <Numeros rotulo="Retrato da obra neste mês" itens={numerosDoRetrato(foto)} />
        </>
      )}

      {etapas.length > 0 && (
        <section>
          <h3 className="mb-2 text-sm font-semibold">
            Orçado × comprometido
            <span className="ml-2 font-sans text-xs font-normal text-muted-foreground">por etapa, em reais</span>
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr className="border-b border-foreground/70">
                  <th scope="col" className="pb-1.5 text-left font-normal">
                    Etapa
                  </th>
                  <th scope="col" className="pb-1.5 pl-3 text-right font-normal">
                    Orçado
                  </th>
                  <th scope="col" className="pb-1.5 pl-3 text-right font-normal">
                    Comprometido
                  </th>
                  <th scope="col" className="pb-1.5 pl-3 text-right font-normal">
                    Do orçado
                  </th>
                </tr>
              </thead>
              <tbody>
                {etapas.map((e) => (
                  <tr key={`${e.natureza}:${e.etapaId}`} className="border-b">
                    <th scope="row" className="py-1.5 text-left font-normal">
                      {e.nome}
                    </th>
                    <td className="py-1.5 pl-3 text-right tabular-nums">{e.orcado > 0 ? formatDecimalBR(e.orcado) : "-"}</td>
                    <td className={`py-1.5 pl-3 text-right tabular-nums ${e.passou ? "font-semibold text-destructive" : ""}`}>{formatDecimalBR(e.comprometido)}</td>
                    <td className={`py-1.5 pl-3 text-right tabular-nums ${e.passou ? "text-destructive" : ""}`}>{e.doOrcado === null ? "-" : formatPct(e.doOrcado, 1)}</td>
                  </tr>
                ))}
                <tr className="border-t-2 border-t-foreground/70 font-semibold">
                  <th scope="row" className="py-1.5 text-left">
                    Total
                  </th>
                  <td className="py-1.5 pl-3 text-right tabular-nums">{total.orcado > 0 ? formatDecimalBR(total.orcado) : "-"}</td>
                  <td className={`py-1.5 pl-3 text-right tabular-nums ${passouDoOrcado(total) ? "text-destructive" : ""}`}>{formatDecimalBR(comprometido(total))}</td>
                  <td className="py-1.5 pl-3 text-right tabular-nums">{total.orcado > 0 ? formatPct(Math.round((comprometido(total) / total.orcado) * 10_000), 1) : "-"}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            <Link href={comParams("/orcamento", { obra: obraId })} className="underline underline-offset-4">
              Ver a apropriação por item
            </Link>
          </p>
        </section>
      )}

      {apropriacao && (apropriacao.semEtapa !== 0 || apropriacao.semItem !== 0) && (
        <section>
          <h3 className="mb-2 text-sm font-semibold">Apropriação incompleta</h3>
          <ul className="grid gap-1 text-sm">
            {apropriacao.semEtapa !== 0 && (
              <li className="flex items-baseline justify-between gap-4 border-b pb-1">
                <span>Custo sem etapa do orçamento</span>
                <strong className="font-semibold whitespace-nowrap tabular-nums">{formatBRL(apropriacao.semEtapa)}</strong>
              </li>
            )}
            {apropriacao.semItem !== 0 && (
              <li className="flex items-baseline justify-between gap-4 border-b pb-1">
                <span>Custo sem item do orçamento</span>
                <strong className="font-semibold whitespace-nowrap tabular-nums">{formatBRL(apropriacao.semItem)}</strong>
              </li>
            )}
          </ul>
        </section>
      )}

      {suprimentos && (
        <section>
          <h3 className="mb-2 text-sm font-semibold">
            Suprimentos
            <span className="ml-2 font-sans text-xs font-normal text-muted-foreground">o que ainda não chegou</span>
          </h3>
          <ul className="grid gap-1 text-sm">
            <li className="flex items-baseline justify-between gap-4 border-b pb-1">
              <span>Solicitado, ainda não é compromisso</span>
              <strong className="font-semibold whitespace-nowrap tabular-nums">{formatBRL(suprimentos.solicitado)}</strong>
            </li>
            <li className="flex items-baseline justify-between gap-4 border-b pb-1">
              <span>
                Pedidos a entregar
                {suprimentos.pedidos.atrasados > 0 && <span className="text-destructive">, {suprimentos.pedidos.atrasados} atrasado{suprimentos.pedidos.atrasados === 1 ? "" : "s"}</span>}
              </span>
              <strong className="font-semibold whitespace-nowrap tabular-nums">{formatBRL(suprimentos.pedidos.falta)}</strong>
            </li>
            <li className="flex items-baseline justify-between gap-4 border-b pb-1">
              <span>
                Contratos a medir
                {suprimentos.contratos.atrasados > 0 && <span className="text-destructive">, {suprimentos.contratos.atrasados} atrasado{suprimentos.contratos.atrasados === 1 ? "" : "s"}</span>}
              </span>
              <strong className="font-semibold whitespace-nowrap tabular-nums">{formatBRL(suprimentos.contratos.falta)}</strong>
            </li>
            <li className="flex items-baseline justify-between gap-4 border-b pb-1">
              <span>Entra no comprometido</span>
              <strong className="font-semibold whitespace-nowrap tabular-nums">{formatBRL(suprimentos.entra)}</strong>
            </li>
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">
            <Link href={comParams("/suprimentos", { obra: obraId })} className="underline underline-offset-4">
              Ver pedidos, contratos e solicitações
            </Link>
          </p>
        </section>
      )}
    </div>
  );
}
