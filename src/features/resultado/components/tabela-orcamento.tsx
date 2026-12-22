import { ChevronDown, ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { CUSTO_NATUREZA_LABEL } from "@/lib/domain";
import { formatDecimalBR } from "@/lib/money";
import { formatPct } from "@/lib/percent";
import { comParams } from "@/lib/url";
import { cn } from "@/lib/utils";
import { type Soma, comprometido, porNatureza, saldo } from "../calculos";
import { chaveEtapa } from "../filtros";
import type { DadosDoOrcamento } from "../orcamento";
import { BarraDoOrcado } from "./barra-do-orcado";
import { Composicao } from "./composicao";

const ROTA = "/orcamento";

/** Sem nenhum orçado na tabela não há com o que comparar: ficam só o comprometido e o pago. */
export const temOrcado = (total: Soma): boolean => total.orcado > 0;

/** Percentual, valores e barra: as mesmas colunas em todos os níveis da tabela. */
function Colunas({ soma, total }: { soma: Soma; total: Soma }) {
  const n = "px-2 text-right tabular-nums whitespace-nowrap";
  if (!temOrcado(total)) {
    return (
      <>
        <td className={n}>{formatDecimalBR(comprometido(soma))}</td>
        <td className={cn(n, "pr-0")}>{formatDecimalBR(soma.pago)}</td>
      </>
    );
  }
  return (
    <>
      <td className={n}>{formatPct(Math.round((soma.orcado / total.orcado) * 10_000), 1)}</td>
      <td className={n}>{formatDecimalBR(soma.orcado)}</td>
      <td className={n}>{formatDecimalBR(comprometido(soma))}</td>
      <td className={n}>{formatDecimalBR(soma.pago)}</td>
      <td className={cn(n, saldo(soma) < 0 && "text-destructive")}>{formatDecimalBR(saldo(soma))}</td>
      <td className="w-60 py-1.5 pl-4">
        <BarraDoOrcado soma={soma} />
      </td>
    </>
  );
}

const LINHA = "border-b border-linha";

function Cabecalho({ primeira, unidade, total }: { primeira: string; unidade: boolean; total: Soma }) {
  const th = "border-b px-2 pb-1.5 text-xs font-medium text-muted-foreground";
  const comparar = temOrcado(total);
  return (
    <thead>
      <tr>
        <th scope="col" className={cn(th, "pl-0 text-left")}>{primeira}</th>
        {unidade && <th scope="col" className={cn(th, "text-left")}>Unidade</th>}
        {(comparar ? ["% do total", "Orçado", "Comprometido", "Pago", "Saldo"] : ["Comprometido", "Pago"]).map((titulo) => (
          <th key={titulo} scope="col" className={cn(th, "text-right whitespace-nowrap", !comparar && "last:pr-0")}>{titulo}</th>
        ))}
        {comparar && <th scope="col" className={cn(th, "pr-0 pl-4 text-left whitespace-nowrap")}>Comprometido sobre o orçado</th>}
      </tr>
    </thead>
  );
}

const Moldura = ({ children }: { children: ReactNode }) => (
  <div className="-mx-4 overflow-x-auto px-4">
    <table className="w-full min-w-3xl border-collapse text-sm">{children}</table>
  </div>
);

/** Etapas por natureza; a etapa aberta mostra os itens e o item escolhido mostra os documentos dele. */
export function TabelaPorEtapa({ d }: { d: DadosDoOrcamento }) {
  const { filtros: f, aberta } = d;
  const comUnidade = d.unidades.length > 0;
  const colunas = (temOrcado(d.total) ? 7 : 3) + Number(comUnidade);
  const base = { obra: d.obra.id, unidade: f.unidade, custo: f.custo };
  const chaveAberta = aberta ? `${aberta.natureza}:${aberta.etapa}` : null;

  return (
    <Moldura>
      <Cabecalho primeira="Etapa e item" unidade={comUnidade} total={d.total} />
      {porNatureza(d.etapas).map((g) => (
        <tbody key={g.natureza}>
          <tr className={cn(LINHA, "font-semibold")}>
            <th scope="rowgroup" className="py-1.5 pr-2 text-left font-semibold">
              {CUSTO_NATUREZA_LABEL[g.natureza]}
            </th>
            {comUnidade && <td />}
            <Colunas soma={g.soma} total={d.total} />
          </tr>
          {g.etapas.map((e) => {
            const chave = chaveEtapa(e);
            const ehAberta = chave === chaveAberta;
            return [
              <tr key={chave} className={cn(LINHA, ehAberta && "font-semibold")}>
                <th scope="row" className={cn("py-1.5 pr-2 pl-3 text-left", ehAberta ? "font-semibold" : "font-normal")}>
                  <Link
                    href={comParams(ROTA, { ...base, aberta: ehAberta ? "nenhuma" : chave })}
                    scroll={false}
                    aria-expanded={ehAberta}
                    className="inline-flex items-center gap-1.5 rounded-sm outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    {ehAberta ? <ChevronDown aria-hidden className="size-4 shrink-0" /> : <ChevronRight aria-hidden className="size-4 shrink-0" />}
                    {e.nome}
                  </Link>
                </th>
                {comUnidade && <td />}
                <Colunas soma={e} total={d.total} />
              </tr>,
              ...(ehAberta
                ? aberta!.itens.flatMap((i) => {
                    const escolhido = d.composicao?.linha === i.linha;
                    return [
                      <tr key={i.linha} className={cn(LINHA, escolhido && "bg-accent")}>
                        <th scope="row" className="py-1.5 pr-2 pl-9 text-left font-normal">
                          <Link
                            href={comParams(ROTA, { ...base, aberta: chave, pagina: aberta!.pagina > 1 ? aberta!.pagina : undefined, item: escolhido ? undefined : i.linha })}
                            scroll={false}
                            aria-expanded={escolhido}
                            title={i.codigo ? `Item ${i.codigo}` : undefined}
                            className="rounded-sm outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                          >
                            {i.nome}
                          </Link>
                        </th>
                        {comUnidade && <td className="px-2 whitespace-nowrap">{i.unidadeNome ?? i.unidadeCodigo}</td>}
                        <Colunas soma={i} total={d.total} />
                      </tr>,
                      escolhido && (
                        <tr key={`${i.linha}-documentos`}>
                          <td colSpan={colunas} className="border-b bg-accent/50 px-4 pt-3 pb-4 pl-9">
                            <Composicao obra={d.obra.id} item={i} documentos={d.composicao!.documentos} total={d.composicao!.total} />
                          </td>
                        </tr>
                      ),
                    ];
                  })
                : []),
              ehAberta && aberta!.totalPaginas > 1 && (
                <tr key={`${chave}-paginas`} className={LINHA}>
                  <td colSpan={colunas} className="py-2 pl-9 text-xs text-muted-foreground">
                    Itens da página {aberta!.pagina} de {aberta!.totalPaginas} ({aberta!.totalItens} no total).{" "}
                    {aberta!.pagina > 1 && (
                      <Link scroll={false} className="mr-3 font-medium text-foreground underline underline-offset-4" href={comParams(ROTA, { ...base, aberta: chave, pagina: aberta!.pagina - 1 })}>
                        Itens anteriores
                      </Link>
                    )}
                    {aberta!.pagina < aberta!.totalPaginas && (
                      <Link scroll={false} className="font-medium text-foreground underline underline-offset-4" href={comParams(ROTA, { ...base, aberta: chave, pagina: aberta!.pagina + 1 })}>
                        Próximos itens
                      </Link>
                    )}
                  </td>
                </tr>
              ),
            ];
          })}
        </tbody>
      ))}
      <Total d={d} unidade={comUnidade} />
    </Moldura>
  );
}

/** Uma linha por unidade construtiva; o nome leva às etapas dela. */
export function TabelaPorUnidade({ d }: { d: DadosDoOrcamento }) {
  return (
    <Moldura>
      <Cabecalho primeira="Unidade" unidade={false} total={d.total} />
      <tbody>
        {d.porUnidade!.map((u) => (
          <tr key={u.codigo} className={LINHA}>
            <th scope="row" className="py-1.5 pr-2 text-left font-medium">
              {u.codigo === "" ? (
                <span className="text-muted-foreground">{u.nome}</span>
              ) : (
                <Link href={comParams(ROTA, { obra: d.obra.id, custo: d.filtros.custo, unidade: u.codigo })} scroll={false} className="rounded-sm outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
                  {u.nome}
                </Link>
              )}
            </th>
            <Colunas soma={u} total={d.total} />
          </tr>
        ))}
      </tbody>
      <Total d={d} unidade={false} />
    </Moldura>
  );
}

function Total({ d, unidade }: { d: DadosDoOrcamento; unidade: boolean }) {
  return (
    <tfoot>
      <tr className="border-t-2 border-foreground font-semibold">
        <th scope="row" className="py-2 pr-2 text-left font-semibold">
          {d.filtros.unidade || d.filtros.custo ? "Total do filtro" : "Total da obra"}
        </th>
        {unidade && <td />}
        <Colunas soma={d.total} total={d.total} />
      </tr>
    </tfoot>
  );
}
