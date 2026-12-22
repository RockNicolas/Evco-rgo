import { BarraDaTela } from "@/components/barra-da-tela";
import { Bloco, type Numero, Numeros } from "@/components/painel/bloco";
import { Colunas } from "@/components/painel/colunas";
import { FiltroSelect } from "@/components/painel/filtros";
import { PaginationLinks } from "@/components/pagination-links";
import { can } from "@/features/auth/policies";
import { requireContext } from "@/features/auth/session";
import { explicarBaixa } from "@/features/contas/baixas";
import { FiltrosContas } from "@/features/contas/components/filtros-contas";
import { TabelaContas, quantasContas } from "@/features/contas/components/tabela-contas";
import { resolverPagas } from "@/features/contas/filtros";
import { LIMITES_CONTAS, TAMANHO_PAGINA, carregarContasPagas } from "@/features/contas/queries";
import { adicionarMeses, hojeEmSaoPaulo, mesDe, mesPorExtenso, rotuloMes } from "@/features/dashboards/periodo";
import { ExportarBotoes } from "@/features/exportacoes/components/exportar-botoes";
import { formatBRL, formatBRLCurto } from "@/lib/money";
import { formatPct } from "@/lib/percent";
import { comParams, umValorPorParam } from "@/lib/url";

export const metadata = { title: "Contas pagas — EVCO" };

const ROTA = "/contas-pagas";

export default async function ContasPagasPage({ searchParams }: PageProps<"/contas-pagas">) {
  const ctx = await requireContext();
  const hoje = hojeEmSaoPaulo();
  const d = await carregarContasPagas(ctx, resolverPagas(umValorPorParam(await searchParams), hoje), hoje);
  const { filtros: f, totais, lista } = d;
  const mesAtual = f.mes === mesDe(hoje);
  const params = { empresa: f.empresa, obra: f.obra, unidade: f.unidade, etapa: f.etapa, q: f.q, mes: mesAtual ? undefined : f.mes };
  const nomeDoMes = mesPorExtenso(f.mes);
  const semOrcamento = totais.pago - totais.foraDoCusto - totais.doOrcado;

  const numeros: Numero[] = [
    {
      rotulo: f.obra ? "Pago na obra" : "Pago nas obras",
      valor: formatBRLCurto(totais.pago),
      detalhe: totais.foraDoCusto !== 0 ? `Inclui ${formatBRL(totais.foraDoCusto)} fora do custo da obra (como devolução a sócios).` : undefined,
    },
    // Com busca, o pago é só o do que foi buscado: comparar com o orçado inteiro enganaria.
    f.q
      ? { rotulo: "Do orçado", valor: "Não se compara", detalhe: "A busca pega só uma parte do que foi pago" }
      : totais.orcado <= 0
        ? { rotulo: "Do orçado", valor: "Sem orçado" }
        : {
            rotulo: "Do orçado",
            valor: formatPct(Math.round((totais.doOrcado / totais.orcado) * 10_000), 0),
            detalhe: `Orçado: ${formatBRLCurto(totais.orcado)}${semOrcamento !== 0 ? `. Sem contar ${formatBRLCurto(semOrcamento)} de obras sem orçamento` : ""}`,
          },
    { rotulo: `Em ${mesPorExtenso(adicionarMeses(f.mes, -1))}`, valor: formatBRLCurto(totais.doMesAnterior) },
    { rotulo: `Em ${nomeDoMes}${mesAtual ? `, até o dia ${Number(hoje.slice(8))}` : ""}`, valor: formatBRLCurto(totais.doMes) },
  ];

  return (
    <>
      <BarraDaTela
        titulo="Contas pagas"
        descricao="Para onde foi o dinheiro: tudo o que saiu do caixa, pela data do pagamento."
        acoes={can(ctx, "exportar", "relatorio") && lista.total > 0 ? <ExportarBotoes rota="/api/exportacoes/contas-pagas" params={params} total={lista.total} limites={LIMITES_CONTAS} /> : undefined}
      >
        <FiltrosContas action={ROTA} filtros={f} opcoes={d.opcoes}>
          <FiltroSelect name="mes" rotulo="Mês" valor={mesAtual ? "" : f.mes} opcoes={d.mesesDisponiveis.map((m) => ({ value: m === mesDe(hoje) ? "" : m, label: mesPorExtenso(m) }))} />
        </FiltrosContas>
      </BarraDaTela>

      <Numeros rotulo="Totais pagos" itens={numeros} />

      <Bloco titulo="Pago por mês" nota="clique em um mês para ver os pagamentos">
        <Colunas
          rotulo="Total pago em cada mês"
          altura={150}
          colunas={d.meses.map((m) => ({
            chave: m.mes,
            rotulo: rotuloMes(m.mes).replace("/20", "/"),
            nome: mesPorExtenso(m.mes),
            partes: [{ cor: "pago", nome: "Pago", valor: m.valor }],
            href: comParams(ROTA, { ...params, mes: m.mes === mesDe(hoje) ? undefined : m.mes }),
            ativa: m.mes === f.mes,
          }))}
        />
      </Bloco>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_18rem]">
        <Bloco titulo={`Pagamentos de ${nomeDoMes}`} nota={lista.total > 0 ? `${quantasContas(lista.total)}, ${formatBRLCurto(lista.soma)}` : undefined}>
          {lista.total === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">Nenhum pagamento em {nomeDoMes} com esses filtros.</p>
          ) : (
            <TabelaContas contas={lista.contas} tela="pagas" hoje={hoje} comObra={!f.obra} soma={lista.soma} total={lista.total} />
          )}
          {lista.total > TAMANHO_PAGINA && <PaginationLinks basePath={ROTA} params={params} pagina={lista.pagina} totalPaginas={lista.totalPaginas} total={lista.total} />}
        </Bloco>

        <Bloco titulo="Fora da soma">
          <p className="text-sm text-muted-foreground">Baixas de {nomeDoMes} em que o dinheiro não saiu do caixa.</p>
          {d.foraDaSoma.length === 0 ? (
            <p className="text-sm">Nenhuma neste mês.</p>
          ) : (
            <ul className="grid text-sm">
              {d.foraDaSoma.map((b) => (
                <li key={b.tipo} className="grid gap-0.5 border-t border-linha py-2 first:border-t-0">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="font-medium">
                      {b.tipo}
                      {b.quantidade > 1 && ` (${b.quantidade})`}
                    </span>
                    <span className="font-semibold whitespace-nowrap tabular-nums">{formatBRL(b.valor)}</span>
                  </span>
                  <span className="text-xs text-muted-foreground">{explicarBaixa(b.tipo)}</span>
                </li>
              ))}
            </ul>
          )}
          {(f.unidade || f.etapa || f.q) && d.foraDaSoma.length > 0 && <p className="text-xs text-muted-foreground">Estas baixas são da obra inteira: elas não têm unidade nem etapa.</p>}
        </Bloco>
      </div>
    </>
  );
}
