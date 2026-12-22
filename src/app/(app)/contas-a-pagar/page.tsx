import { BarraDaTela } from "@/components/barra-da-tela";
import { Bloco, Legenda, Numeros } from "@/components/painel/bloco";
import { Colunas } from "@/components/painel/colunas";
import { FiltroSelect } from "@/components/painel/filtros";
import { PaginationLinks } from "@/components/pagination-links";
import { can } from "@/features/auth/policies";
import { requireContext } from "@/features/auth/session";
import { FiltrosContas } from "@/features/contas/components/filtros-contas";
import { TabelaContas, quantasContas } from "@/features/contas/components/tabela-contas";
import { PRAZOS, PRAZO_PADRAO, PRAZO_ROTULO, filtrosAPagarSchema } from "@/features/contas/filtros";
import { LIMITES_CONTAS, TAMANHO_PAGINA, carregarContasAPagar } from "@/features/contas/queries";
import { hojeEmSaoPaulo } from "@/features/dashboards/periodo";
import { ExportarBotoes } from "@/features/exportacoes/components/exportar-botoes";
import { formatBRL, formatBRLCurto } from "@/lib/money";
import { comParams, umValorPorParam } from "@/lib/url";

export const metadata = { title: "Contas a pagar — EVCO" };

const ROTA = "/contas-a-pagar";

export default async function ContasAPagarPage({ searchParams }: PageProps<"/contas-a-pagar">) {
  const ctx = await requireContext();
  const hoje = hojeEmSaoPaulo();
  const d = await carregarContasAPagar(ctx, filtrosAPagarSchema.parse(umValorPorParam(await searchParams)), hoje);
  const { filtros: f, totais, lista } = d;
  const params = { empresa: f.empresa, obra: f.obra, unidade: f.unidade, etapa: f.etapa, tipo: f.tipo, q: f.q, prazo: f.prazo === PRAZO_PADRAO ? undefined : f.prazo };

  return (
    <>
      <BarraDaTela
        titulo="Contas a pagar"
        descricao="O que vence e quando, separando o que já tem nota do que ainda é previsão."
        acoes={can(ctx, "exportar", "relatorio") && lista.total > 0 ? <ExportarBotoes rota="/api/exportacoes/contas-a-pagar" params={params} total={lista.total} limites={LIMITES_CONTAS} /> : undefined}
      >
        <FiltrosContas action={ROTA} filtros={f} opcoes={d.opcoes}>
          <FiltroSelect name="tipo" rotulo="Tipo" valor={f.tipo} opcoes={[{ value: "", label: "todos" }, { value: "nota", label: "com nota" }, { value: "previsao", label: "previsão" }]} />
          <FiltroSelect name="prazo" rotulo="Mostrar" valor={f.prazo === PRAZO_PADRAO ? "" : f.prazo} opcoes={PRAZOS.map((p) => ({ value: p === PRAZO_PADRAO ? "" : p, label: PRAZO_ROTULO[p] }))} />
        </FiltrosContas>
      </BarraDaTela>

      <Numeros
        rotulo="Totais em aberto"
        itens={[
          { rotulo: "Vencidas", valor: formatBRLCurto(totais.vencidas), alerta: totais.vencidas > 0 },
          { rotulo: "Com nota", valor: formatBRLCurto(totais.comNota) },
          { rotulo: "Previsão, sem nota", valor: formatBRLCurto(totais.previsao) },
          {
            rotulo: "Total em aberto",
            valor: formatBRLCurto(totais.total),
            detalhe: totais.foraDoCusto !== 0 ? `Inclui ${formatBRL(totais.foraDoCusto)} fora do custo da obra (como devolução a sócios).` : undefined,
          },
        ]}
      />

      <Bloco titulo="Por prazo" nota="em dias a partir de hoje" acoes={<Legenda itens={[["aPagar", "Com nota"], ["previsao", "Previsão, sem nota"]]} />}>
        <Colunas
          rotulo="Contas em aberto por prazo"
          colunas={d.prazos.faixas.map((x) => ({
            chave: x.faixa,
            rotulo: x.faixa === "ate30" ? "Até 30" : x.faixa === "mais120" ? "Mais de 120" : x.rotulo.replace(" dias", ""),
            nome: x.rotulo,
            alerta: x.faixa === "vencidas",
            partes: [
              { cor: "aPagar", nome: "Com nota", valor: x.efetivo },
              { cor: "previsao", nome: "Previsão", valor: x.previsao },
            ],
            href: comParams(ROTA, { ...params, prazo: x.faixa }),
            ativa: f.prazo === x.faixa,
          }))}
        />
        {d.prazos.semVencimento !== 0 && <p className="text-xs text-muted-foreground">Fora do gráfico: {formatBRL(d.prazos.semVencimento)} sem data de vencimento.</p>}
      </Bloco>

      <Bloco titulo={PRAZO_ROTULO[f.prazo]} nota={lista.total > 0 ? `${quantasContas(lista.total)}, ${formatBRLCurto(lista.soma)}` : undefined}>
        {lista.total === 0 ? (
          <p className="py-6 text-sm text-muted-foreground">{totais.total === 0 ? "Nenhuma conta em aberto com esses filtros." : "Nenhuma conta neste prazo. Clique em outra coluna do gráfico para ver as demais."}</p>
        ) : (
          <TabelaContas contas={lista.contas} tela="a_pagar" hoje={hoje} comObra={!f.obra} soma={lista.soma} total={lista.total} />
        )}
        {lista.total > TAMANHO_PAGINA && <PaginationLinks basePath={ROTA} params={params} pagina={lista.pagina} totalPaginas={lista.totalPaginas} total={lista.total} />}
      </Bloco>
    </>
  );
}
