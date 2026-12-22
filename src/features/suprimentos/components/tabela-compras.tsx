import { ChevronDown, ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { SEM_ETAPA } from "@/features/resultado/constantes";
import { formatDateBR } from "@/lib/dates";
import { COMPRA_SITUACAO_LABEL, type CompromissoTipo } from "@/lib/domain";
import { formatBRL, formatDecimalBR } from "@/lib/money";
import { formatPct } from "@/lib/percent";
import { comParams } from "@/lib/url";
import { cn } from "@/lib/utils";
import { type Compra, type ResumoDaLista, contaDaCompra, feitoBps } from "../calculos";
import { assumido } from "../conta";
import type { CompraAberta, Pagina } from "../queries";
import { ContaDoComprometido } from "./conta";

export const ROTA = "/suprimentos";

const TEXTOS: Record<CompromissoTipo, { numero: string; oque: string; feito: string; falta: string; prazo: string }> = {
  pedido: { numero: "Pedido", oque: "Material", feito: "Entregue", falta: "Falta entregar", prazo: "Próxima entrega" },
  contrato: { numero: "Contrato", oque: "Serviço", feito: "Medido", falta: "Falta medir", prazo: "Vigência até" },
};

const TH = "border-b px-2 pb-1.5 text-xs font-medium whitespace-nowrap text-muted-foreground";
/** No celular ficam só o percentual e o que falta: a barra e o valor cheio aparecem quando há largura (o valor também está no detalhe). */
const SO_COM_LARGURA = "hidden @md:table-cell";
const LINK = "rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50";

/** Pedidos ou contratos, um por linha. O número abre a linha e mostra a conta, os itens do orçamento e as medições. */
export function TabelaDeCompras({ tipo, lista, resumo, aberta, params, hoje, filtrado }: {
  tipo: CompromissoTipo;
  lista: Pagina<Compra>;
  resumo: ResumoDaLista;
  aberta: CompraAberta | null;
  /** Filtros e páginas atuais, sem a compra aberta. */
  params: Record<string, string | undefined>;
  hoje: string;
  filtrado: boolean;
}) {
  const t = TEXTOS[tipo];
  return (
    <div className="@container -mx-4 overflow-x-auto px-2">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr>
            <th scope="col" className={cn(TH, "text-left")}>{t.numero}</th>
            <th scope="col" className={cn(TH, "text-left")}>{t.oque}</th>
            <th scope="col" className={cn(TH, "text-left")}>{t.feito}</th>
            <th scope="col" className={cn(TH, SO_COM_LARGURA, "text-right")}>Valor</th>
            <th scope="col" className={cn(TH, "text-right")}>Falta</th>
          </tr>
        </thead>
        <tbody>
          {lista.linhas.map((c) => {
            const escolhida = aberta?.id === c.id;
            return [
              <tr key={c.id} className={cn("border-b border-linha align-top", escolhida && "bg-accent")}>
                <th scope="row" className="px-2 py-1.5 text-left font-normal">
                  <Link href={comParams(ROTA, { ...params, aberto: escolhida ? undefined : c.id })} scroll={false} aria-expanded={escolhida} className={cn(LINK, "inline-flex items-center gap-1 whitespace-nowrap")}>
                    {escolhida ? <ChevronDown aria-hidden className="size-4 shrink-0" /> : <ChevronRight aria-hidden className="size-4 shrink-0" />}
                    {c.numero}
                  </Link>
                </th>
                <td className="px-2 py-1.5">
                  <span className="font-semibold">{c.descricao ?? "Sem descrição"}</span>
                  <span className="block text-xs text-muted-foreground">{[c.fornecedor, daEtapa(c.etapas)].filter(Boolean).join(". ")}</span>
                  <Situacao c={c} hoje={hoje} />
                </td>
                <td className="px-2 py-1.5">
                  <Feito bps={feitoBps(c)} />
                </td>
                <td className={cn(SO_COM_LARGURA, "px-2 py-1.5 text-right whitespace-nowrap tabular-nums")}>{formatDecimalBR(c.valor)}</td>
                <td className="px-2 py-1.5 text-right font-semibold whitespace-nowrap tabular-nums">
                  {c.saldoConhecido || c.falta > 0 ? formatDecimalBR(c.falta) : <span className="text-xs font-normal text-muted-foreground">não informado</span>}
                </td>
              </tr>,
              escolhida && (
                <tr key={`${c.id}-aberta`}>
                  <td colSpan={5} className="border-b bg-accent/50 p-0">
                    {/* Se a tabela não couber e rolar para o lado, o detalhe fica parado, na largura da tela. */}
                    <div className="sticky left-0 w-[100cqw] px-4 pt-3 pb-4">
                      <Detalhe c={c} a={aberta} obra={params.obra!} hoje={hoje} />
                    </div>
                  </td>
                </tr>
              ),
            ];
          })}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-foreground font-semibold">
            <th scope="row" colSpan={3} className="px-2 py-2 text-left font-semibold">
              {filtrado ? "Total do filtro" : "Total"}
              {resumo.quantidade > lista.linhas.length && ` (${resumo.quantidade})`}
            </th>
            <td className={cn(SO_COM_LARGURA, "px-2 py-2 text-right whitespace-nowrap tabular-nums")}>{formatDecimalBR(resumo.valor)}</td>
            <td className="px-2 py-2 text-right whitespace-nowrap tabular-nums">{formatDecimalBR(resumo.falta)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

const daEtapa = (etapas: string[]): string => (etapas.length === 0 ? "Sem etapa" : etapas.length === 1 ? etapas[0]! : `${etapas[0]} e mais ${etapas.length - 1}`);

/** O que foge do normal numa compra. A autorizada e em dia não precisa dizer nada. */
function Situacao({ c, hoje }: { c: Compra; hoje: string }) {
  const avisos: ReactNode[] = [];
  if (c.atrasado) {
    avisos.push(
      <span key="atraso" className="text-destructive">
        Entrega atrasada{c.prazo && c.prazo < hoje ? `, era ${formatDateBR(c.prazo)}` : ""}
      </span>,
    );
  }
  if (c.situacao !== "autorizado") avisos.push(<span key="situacao">{COMPRA_SITUACAO_LABEL[c.situacao]}{assumido(c) ? "" : ", ainda não soma"}</span>);
  const { duvida } = contaDaCompra(c);
  if (duvida > 0) avisos.push(<span key="duvida">{formatBRL(duvida)} a conferir no contas a pagar</span>);
  if (avisos.length === 0) return null;
  return <span className="mt-0.5 grid text-xs font-medium">{avisos}</span>;
}

function Feito({ bps }: { bps: number | null }) {
  if (bps === null) return <span className="text-xs text-muted-foreground">não informado</span>;
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden className="relative hidden h-2.5 w-16 shrink-0 overflow-hidden rounded-full bg-a-comprometer @md:block">
        <span className="absolute inset-y-0 left-0 bg-muted-foreground" style={{ width: `${bps / 100}%` }} />
      </span>
      <span className="w-9 text-right tabular-nums">{formatPct(bps, 0)}</span>
    </span>
  );
}

const Secao = ({ titulo, children }: { titulo: string; children: ReactNode }) => (
  <section className="grid gap-1.5">
    <h3 className="text-sm font-semibold">{titulo}</h3>
    {children}
  </section>
);

function Detalhe({ c, a, obra, hoje }: { c: Compra; a: CompraAberta; obra: string; hoje: string }) {
  const t = TEXTOS[c.tipo];
  const feito = c.valor - c.saldo + c.aLiberar;
  const fatos: [string, string][] = [
    ["Situação", COMPRA_SITUACAO_LABEL[c.situacao]],
    ["Data", c.data ? formatDateBR(c.data)! : "Não informada"],
    [t.prazo, c.prazo ? formatDateBR(c.prazo)! : "Não informada"],
    ["Valor", formatBRL(c.valor)],
    // O pedido com quantidade cancelada também baixa o saldo: não dá para separar do que chegou.
    ...(c.saldoConhecido && feito > 0 ? [[c.tipo === "pedido" ? "Entregue ou cancelado" : "Medido", formatBRL(feito)] as [string, string]] : []),
    ...(a.aditivos > 0 ? [["Aditivos", `${a.aditivos}, ${formatBRL(a.aditivosCentavos)}`] as [string, string]] : []),
  ];
  const parcial = c.falta !== c.saldo;
  return (
    <div className="grid gap-4">
      <dl className="flex flex-wrap gap-x-6 gap-y-1.5">
        {fatos.map(([rotulo, valor]) => (
          <div key={rotulo}>
            <dt className="text-xs text-muted-foreground">{rotulo}</dt>
            <dd className={cn("whitespace-nowrap tabular-nums", rotulo === t.prazo && c.atrasado && c.prazo && c.prazo < hoje && "text-destructive")}>{valor}</dd>
          </div>
        ))}
      </dl>

      <Secao titulo="Quanto entra no comprometido">
        <ContaDoComprometido conta={contaDaCompra(c)} falta={`${t.falta}${parcial ? ", na parte filtrada" : ""}${c.aLiberar > 0 ? " ou virar título" : ""}`} titulo={a.tituloPrevisao} />
      </Secao>

      {a.fatias.length > 0 && (
        <Secao titulo="Em que itens do orçamento">
          <ul className="grid">
            {a.fatias.map((f) => (
              <li key={`${f.linha}-${f.etapaId}`} className="flex justify-between gap-4 border-b border-linha py-1 last:border-b-0">
                <span>
                  <Link href={comParams("/orcamento", { obra, aberta: `${f.natureza}:${f.etapaId ?? SEM_ETAPA}`, item: f.linha })} className={cn(LINK, "underline")}>
                    {f.item ?? "Sem item do orçamento"}
                  </Link>
                  <span className="block text-xs text-muted-foreground">{[f.unidade ?? "Sem unidade", f.etapa ?? "Sem etapa"].join(". ")}</span>
                </span>
                <span className="text-right whitespace-nowrap tabular-nums">{formatBRL(f.falta)}</span>
              </li>
            ))}
          </ul>
          {a.totalFatias > a.fatias.length && <p className="text-xs text-muted-foreground">Os {a.fatias.length} maiores de {a.totalFatias} itens.</p>}
        </Secao>
      )}

      {a.medicoes.length > 0 && (
        <Secao titulo="Medições">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th scope="col" className={cn(TH, "pl-0 text-left")}>Nº</th>
                <th scope="col" className={cn(TH, "text-left")}>Data</th>
                <th scope="col" className={cn(TH, "text-left")}>Situação</th>
                <th scope="col" className={cn(TH, "pr-0 text-right")}>Valor</th>
              </tr>
            </thead>
            <tbody>
              {a.medicoes.map((m) => (
                <tr key={m.numero} className="border-b border-linha align-top last:border-b-0">
                  <td className="py-1 pr-2 tabular-nums">{m.numero}</td>
                  <td className="px-2 py-1 whitespace-nowrap tabular-nums">{m.data ? formatDateBR(m.data) : ""}</td>
                  <td className="px-2 py-1">{situacaoDaMedicao(m)}</td>
                  <td className="py-1 pl-2 text-right whitespace-nowrap tabular-nums">{formatBRL(m.valor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Secao>
      )}
    </div>
  );
}

/** A medição que gerou título já está no contas a pagar ou no pago; a outra ainda faz parte do que falta. */
function situacaoDaMedicao(m: CompraAberta["medicoes"][number]): string {
  if (m.titulos && m.titulos.length > 0) return `${m.titulos.length === 1 ? "Título" : "Títulos"} ${m.titulos.join(", ")}`;
  if (m.aLiberar > 0) return m.situacao === "autorizado" ? "Autorizada, ainda sem título" : `${COMPRA_SITUACAO_LABEL[m.situacao]}, ainda sem título`;
  return "Já virou título";
}
