import Link from "next/link";
import { type Cor, Marca } from "@/components/painel/bloco";
import { formatDateBR } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { formatPct } from "@/lib/percent";
import { comParams } from "@/lib/url";
import { cn } from "@/lib/utils";
import { comprometido, comprometidoBps, passouDoOrcado } from "../calculos";
import type { DocumentoDaLinha, LinhaItem } from "../queries";
import { textoDoComprometido } from "./barra-do-orcado";
import { Vazio } from "@/components/vazio";

const CONTA_COMO: Record<DocumentoDaLinha["contaComo"], [Cor, string]> = {
  pago: ["pago", "Pago"],
  a_pagar: ["aPagar", "A pagar"],
  previsao: ["previsao", "Previsão"],
  pedido: ["pedidos", "Falta entregar"],
  contrato: ["pedidos", "Falta medir"],
};

/** O que a data quer dizer em cada caso. O pagamento é o comum e dispensa a palavra. */
const DATA_DE: Record<DocumentoDaLinha["contaComo"], string> = { pago: "", a_pagar: "vence ", previsao: "vence ", pedido: "entrega ", contrato: "até " };

/**
 * Como o documento é chamado: o número da nota ou, sem ele, o do título; sem nenhum dos dois, a descrição. O
 * pedido e o contrato são conhecidos pelo número e pelo que foi comprado.
 */
export function nomeDoDocumento(d: Pick<DocumentoDaLinha, "documento" | "titulo" | "parcela" | "descricao"> & { contaComo?: DocumentoDaLinha["contaComo"] }): { nome: string; detalhe: string | null } {
  const titulo = d.titulo ? `Título ${d.titulo}${d.parcela ? `/${d.parcela}` : ""}` : null;
  if (d.documento) return { nome: d.documento, detalhe: d.contaComo === "pedido" || d.contaComo === "contrato" ? d.descricao : titulo };
  return { nome: titulo ?? d.descricao ?? "Sem documento", detalhe: null };
}

/** Os documentos que formam o comprometido de um item, com a parte de cada um que entra nele. O pedido e o contrato abrem em Suprimentos. */
export function Composicao({ obra, item, documentos, total }: { obra: string; item: LinhaItem; documentos: DocumentoDaLinha[]; total: number }) {
  const onde = `${item.nome}${item.unidadeNome ? `, ${item.unidadeNome}` : ""}`;
  if (documentos.length === 0) return <Vazio>Nenhum documento lançado em {onde} até agora.</Vazio>;
  const bps = comprometidoBps(item);
  const th = "border-b px-2 pb-1 text-xs font-medium text-muted-foreground";
  const n = "px-2 py-1 text-right tabular-nums whitespace-nowrap";
  return (
    <div className="grid gap-2">
      <h3 className="text-sm font-semibold">
        O que formou o comprometido de {onde}
      </h3>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr>
            <th scope="col" className={cn(th, "pl-0 text-left")}>Documento</th>
            <th scope="col" className={cn(th, "text-left")}>Fornecedor</th>
            <th scope="col" className={cn(th, "text-left")}>Data</th>
            <th scope="col" className={cn(th, "text-right whitespace-nowrap")}>Valor na obra</th>
            <th scope="col" className={cn(th, "text-right whitespace-nowrap")}>Parte deste item</th>
            <th scope="col" className={cn(th, "text-right whitespace-nowrap")}>Entra no item</th>
            <th scope="col" className={cn(th, "pr-0 pl-4 text-left whitespace-nowrap")}>Conta como</th>
          </tr>
        </thead>
        <tbody>
          {documentos.map((d) => {
            const { nome, detalhe } = nomeDoDocumento(d);
            const [cor, rotulo] = CONTA_COMO[d.contaComo];
            const ehCompra = d.contaComo === "pedido" || d.contaComo === "contrato";
            return (
              <tr key={`${d.chave}-${d.contaComo}-${d.data}`} className="border-b border-linha">
                <td className="py-1 pr-2">
                  {ehCompra ? (
                    <Link href={comParams("/suprimentos", { obra, aberto: d.chave })} className="rounded-sm underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                      {nome}
                    </Link>
                  ) : (
                    nome
                  )}
                  {detalhe && <span className="ml-2 text-xs text-muted-foreground">{detalhe}</span>}
                </td>
                <td className="px-2 py-1">{d.contraparte}</td>
                <td className="px-2 py-1 whitespace-nowrap tabular-nums">{d.data ? `${DATA_DE[d.contaComo]}${formatDateBR(d.data)}` : "Sem data"}</td>
                <td className={n}>{formatBRL(d.cheio)}</td>
                <td className={n}>{d.cheio !== 0 ? formatPct(Math.round((d.entra / d.cheio) * 10_000), 1) : ""}</td>
                <td className={cn(n, "font-medium")}>{formatBRL(d.entra)}</td>
                <td className="py-1 pl-4 whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5">
                    <Marca cor={cor} />
                    {rotulo}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="font-semibold">
            <th scope="row" colSpan={5} className="py-1.5 pr-2 text-left font-semibold">
              Comprometido do item
              {total > documentos.length && <span className="ml-2 text-xs font-normal text-muted-foreground">Mostrando os {documentos.length} mais recentes de {total} documentos; o total considera todos.</span>}
            </th>
            <td className={n}>{formatBRL(comprometido(item))}</td>
            <td className={cn("py-1.5 pl-4 whitespace-nowrap", passouDoOrcado(item) && "text-destructive")}>{bps === null ? "Sem orçado" : `${textoDoComprometido(bps)} do orçado`}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
