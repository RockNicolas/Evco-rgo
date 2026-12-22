import { BarraDaTela } from "@/components/barra-da-tela";
import { Bloco, Legenda, Numeros } from "@/components/painel/bloco";
import { Colunas } from "@/components/painel/colunas";
import { FiltroSelect } from "@/components/painel/filtros";
import { PaginationLinks } from "@/components/pagination-links";
import { Vazio } from "@/components/vazio";
import { can } from "@/features/auth/policies";
import { requireContext } from "@/features/auth/session";
import { COLUNAS_COM_NOMES, intervaloEmTexto } from "@/features/contas/colunas";
import { FiltrosContas } from "@/features/contas/components/filtros-contas";
import { AreaDaLista, FiltrosLigados } from "@/features/contas/components/filtros-da-lista";
import { TabelaContas, quantasContas } from "@/features/contas/components/tabela-contas";
import { PRAZOS, PRAZO_PADRAO, PRAZO_ROTULO, filtrosAPagarSchema, filtrosDaListaAPagar, intervaloDoPrazo, paramsAPagar, rotuloDoPrazo } from "@/features/contas/filtros";
import { LIMITES_CONTAS, TAMANHO_PAGINA, carregarContasAPagar } from "@/features/contas/queries";
import { rotuloDaColuna } from "@/features/dashboards/faixas";
import { hojeEmSaoPaulo } from "@/features/dashboards/periodo";
import { ExportarBotoes } from "@/features/exportacoes/components/exportar-botoes";
import { formatBRL } from "@/lib/money";
import { comParams, umValorPorParam } from "@/lib/url";

export const metadata = { title: "Contas a pagar — EVCO" };

const ROTA = "/contas-a-pagar";

export default async function ContasAPagarPage({ searchParams }: PageProps<"/contas-a-pagar">) {
  const ctx = await requireContext();
  const hoje = hojeEmSaoPaulo();
  const d = await carregarContasAPagar(ctx, filtrosAPagarSchema.parse(umValorPorParam(await searchParams, COLUNAS_COM_NOMES)), hoje);
  const { filtros: f, totais, lista } = d;
  const params = paramsAPagar(f);
  const ligados = filtrosDaListaAPagar(f);
  const comDatas = typeof f.prazo === "object";

  return (
    <>
      <BarraDaTela
        titulo="Contas a pagar"
        descricao="O que vence e quando, separando o que já tem nota do que ainda é previsão."
        acoes={can(ctx, "exportar", "relatorio") && lista.total > 0 ? <ExportarBotoes rota="/api/exportacoes/contas-a-pagar" params={params} total={lista.total} limites={LIMITES_CONTAS} /> : undefined}
      >
        <FiltrosContas action={ROTA} filtros={f} opcoes={d.opcoes}>
          <FiltroSelect name="tipo" rotulo="Tipo" valor={f.tipo} opcoes={[{ value: "", label: "todos" }, { value: "nota", label: "com nota" }, { value: "previsao", label: "previsão" }]} />
          <FiltroSelect
            name="prazo"
            rotulo="Mostrar"
            valor={params.prazo}
            opcoes={[
              ...(typeof f.prazo === "object" ? [{ value: params.prazo!, label: `Vence ${intervaloEmTexto(f.prazo)}` }] : []),
              ...PRAZOS.map((p) => ({ value: p === PRAZO_PADRAO ? "" : p, label: PRAZO_ROTULO[p] })),
            ]}
          />
        </FiltrosContas>
      </BarraDaTela>

      <Numeros
        rotulo="Totais em aberto"
        itens={[
          { rotulo: "Vencidas", valor: formatBRL(totais.vencidas), alerta: totais.vencidas > 0 },
          { rotulo: "Com nota", valor: formatBRL(totais.comNota) },
          { rotulo: "Previsão, sem nota", valor: formatBRL(totais.previsao) },
          {
            rotulo: "Total em aberto",
            valor: formatBRL(totais.total),
            detalhe: totais.foraDoCusto !== 0 ? `Inclui ${formatBRL(totais.foraDoCusto)} fora do custo da obra (como devolução a sócios).` : undefined,
          },
        ]}
      />

      <Bloco titulo="Por prazo" nota="em dias a partir de hoje" acoes={<Legenda itens={[["aPagar", "Com nota"], ["previsao", "Previsão, sem nota"]]} />}>
        <Colunas
          rotulo="Contas em aberto por prazo"
          colunas={d.prazos.faixas.map((x) => ({
            chave: x.faixa,
            rotulo: rotuloDaColuna(x),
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

      <Bloco titulo={rotuloDoPrazo(f.prazo)} nota={lista.total > 0 ? `${quantasContas(lista.total)}, ${formatBRL(lista.soma)}` : undefined}>
        {lista.total === 0 && ligados.length === 0 ? (
          <Vazio>{totais.total === 0 ? "Nenhuma conta em aberto com esses filtros." : "Nenhuma conta neste prazo. Clique em outra coluna do gráfico para ver as demais."}</Vazio>
        ) : (
          <AreaDaLista rota={ROTA} params={params}>
            <FiltrosLigados filtros={ligados} />
            <TabelaContas
              tela="a_pagar"
              lista={lista}
              hoje={hoje}
              comObra={!f.obra}
              filtros={f}
              nomes={d.nomes}
              datas={{ intervalo: intervaloDoPrazo(f.prazo, hoje), limpar: comDatas ? { prazo: null } : undefined }}
              vazio="Nenhuma conta com o que foi escolhido no alto das colunas."
            />
          </AreaDaLista>
        )}
        {lista.total > TAMANHO_PAGINA && <PaginationLinks basePath={ROTA} params={params} pagina={lista.pagina} totalPaginas={lista.totalPaginas} total={lista.total} />}
      </Bloco>
    </>
  );
}
