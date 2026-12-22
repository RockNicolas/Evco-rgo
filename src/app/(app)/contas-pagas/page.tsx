import { BarraDaTela } from "@/components/barra-da-tela";
import { Bloco, type Numero, Numeros } from "@/components/painel/bloco";
import { Colunas } from "@/components/painel/colunas";
import { FiltroSelect } from "@/components/painel/filtros";
import { PaginationLinks } from "@/components/pagination-links";
import { can } from "@/features/auth/policies";
import { requireContext } from "@/features/auth/session";
import { explicarBaixa } from "@/features/contas/baixas";
import { COLUNAS_COM_NOMES, intervaloEmTexto, intervaloNaUrl, semLimites } from "@/features/contas/colunas";
import { FiltrosContas } from "@/features/contas/components/filtros-contas";
import { AreaDaLista, FiltrosLigados } from "@/features/contas/components/filtros-da-lista";
import { TabelaContas, quantasContas } from "@/features/contas/components/tabela-contas";
import { filtrosDaListaPagas, intervaloDasPagas, paramsPagas, periodoDasPagas, resolverPagas } from "@/features/contas/filtros";
import { LIMITES_CONTAS, TAMANHO_PAGINA, carregarContasPagas } from "@/features/contas/queries";
import { adicionarMeses, hojeEmSaoPaulo, mesDe, mesPorExtenso, rotuloMes } from "@/features/dashboards/periodo";
import { ExportarBotoes } from "@/features/exportacoes/components/exportar-botoes";
import { formatBRL } from "@/lib/money";
import { formatPct } from "@/lib/percent";
import { comParams, umValorPorParam } from "@/lib/url";
import { Vazio } from "@/components/vazio";

export const metadata = { title: "Contas pagas — EVCO" };

const ROTA = "/contas-pagas";

export default async function ContasPagasPage({ searchParams }: PageProps<"/contas-pagas">) {
  const ctx = await requireContext();
  const hoje = hojeEmSaoPaulo();
  const d = await carregarContasPagas(ctx, resolverPagas(umValorPorParam(await searchParams, COLUNAS_COM_NOMES), hoje), hoje);
  const { filtros: f, totais, lista } = d;
  const params = paramsPagas(f, hoje);
  const periodo = periodoDasPagas(f);
  const ligados = filtrosDaListaPagas(f, hoje);
  const comDatas = f.periodo !== undefined && !semLimites(f.periodo);
  const semOrcamento = totais.pago - totais.foraDoCusto - totais.doOrcado;

  const numeros: Numero[] = [
    {
      rotulo: f.obra ? "Pago na obra" : "Pago nas obras",
      valor: formatBRL(totais.pago),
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
            detalhe: `Orçado: ${formatBRL(totais.orcado)}${semOrcamento !== 0 ? `. Sem contar ${formatBRL(semOrcamento)} de obras sem orçamento` : ""}`,
          },
    { rotulo: `Em ${mesPorExtenso(adicionarMeses(f.mes, -1))}`, valor: formatBRL(totais.doMesAnterior) },
    { rotulo: `Em ${mesPorExtenso(f.mes)}${f.mes === mesDe(hoje) ? `, até o dia ${Number(hoje.slice(8))}` : ""}`, valor: formatBRL(totais.doMes) },
  ];

  return (
    <>
      <BarraDaTela
        titulo="Contas pagas"
        descricao="Para onde foi o dinheiro: tudo o que saiu do caixa, pela data do pagamento."
        acoes={can(ctx, "exportar", "relatorio") && lista.total > 0 ? <ExportarBotoes rota="/api/exportacoes/contas-pagas" params={params} total={lista.total} limites={LIMITES_CONTAS} /> : undefined}
      >
        <FiltrosContas action={ROTA} filtros={f} opcoes={d.opcoes}>
          <FiltroSelect
            name="mes"
            rotulo="Mês"
            valor={params.mes}
            opcoes={[
              ...(comDatas ? [{ value: params.mes!, label: intervaloEmTexto(f.periodo!) }] : []),
              { value: intervaloNaUrl({}), label: "todos" },
              ...d.mesesDisponiveis.map((m) => ({ value: m === mesDe(hoje) ? "" : m, label: mesPorExtenso(m) })),
            ]}
          />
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
            ativa: !f.periodo && m.mes === f.mes,
          }))}
        />
      </Bloco>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_18rem]">
        <Bloco titulo={`Pagamentos ${periodo}`} nota={lista.total > 0 ? `${quantasContas(lista.total)}, ${formatBRL(lista.soma)}` : undefined}>
          {lista.total === 0 && ligados.length === 0 ? (
            <Vazio>Nenhum pagamento {periodo} com esses filtros.</Vazio>
          ) : (
            <AreaDaLista rota={ROTA} params={params}>
              <FiltrosLigados filtros={ligados} />
              <TabelaContas
                tela="pagas"
                lista={lista}
                hoje={hoje}
                comObra={!f.obra}
                filtros={f}
                nomes={d.nomes}
                datas={{ intervalo: intervaloDasPagas(f), limpar: comDatas ? { mes: paramsPagas({ ...f, periodo: undefined }, hoje).mes ?? null } : undefined }}
                vazio="Nenhum pagamento com o que foi escolhido no alto das colunas."
              />
            </AreaDaLista>
          )}
          {lista.total > TAMANHO_PAGINA && <PaginationLinks basePath={ROTA} params={params} pagina={lista.pagina} totalPaginas={lista.totalPaginas} total={lista.total} />}
        </Bloco>

        <Bloco titulo="Fora da soma">
          <p className="text-sm text-muted-foreground">Baixas {periodo} em que o dinheiro não saiu do caixa.</p>
          {d.foraDaSoma.length === 0 ? (
            <p className="text-sm">{f.periodo ? "Nenhuma neste período." : "Nenhuma neste mês."}</p>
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
