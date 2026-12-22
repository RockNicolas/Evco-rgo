import { BarraDaTela } from "@/components/barra-da-tela";
import { Bloco, Legenda } from "@/components/painel/bloco";
import { FiltroSelect, FormFiltros, SeletorDeObra } from "@/components/painel/filtros";
import { SemObra } from "@/components/painel/sem-obra";
import { requireContext } from "@/features/auth/session";
import { can } from "@/features/auth/policies";
import { ExportarBotoes } from "@/features/exportacoes/components/exportar-botoes";
import { LEGENDA_DO_ORCADO } from "@/features/resultado/components/barra-do-orcado";
import { TabelaPorEtapa, TabelaPorUnidade, temOrcado } from "@/features/resultado/components/tabela-orcamento";
import { filtrosOrcamentoSchema } from "@/features/resultado/filtros";
import { textoDaLeitura } from "@/features/resultado/lido";
import { carregarOrcamento } from "@/features/resultado/orcamento";
import { CUSTO_NATUREZAS, CUSTO_NATUREZA_LABEL } from "@/lib/domain";
import { umValorPorParam } from "@/lib/url";

export const metadata = { title: "Orçamento — EVCO" };

export default async function OrcamentoPage({ searchParams }: PageProps<"/orcamento">) {
  const ctx = await requireContext();
  const { obras, dados: d } = await carregarOrcamento(ctx, filtrosOrcamentoSchema.parse(umValorPorParam(await searchParams)));
  const leitura = d ? textoDaLeitura(d.obra.erpLidoEm) : null;
  const comparar = d ? temOrcado(d.total) : false;
  const filtrado = Boolean(d?.filtros.unidade || d?.filtros.custo);

  return (
    <>
      <BarraDaTela
        titulo="Orçamento"
        descricao="Onde está cada real do orçamento: da etapa ao item, com os documentos que formaram o valor."
        acoes={d && can(ctx, "exportar", "relatorio") ? <ExportarBotoes rota="/api/exportacoes/orcamento" params={{ obra: d.obra.id, unidade: d.filtros.unidade, custo: d.filtros.custo }} formatos={["xlsx"]} /> : undefined}
      >
        {obras.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <FormFiltros action="/orcamento" rotulo="Filtros do orçamento">
              <SeletorDeObra obras={obras} valor={d?.obra.id} />
              {d && (
                <>
                  {d.unidades.length > 0 && (
                    <FiltroSelect name="unidade" rotulo="Unidade" valor={d.filtros.unidade} opcoes={[{ value: "", label: "todas" }, ...d.unidades.map((u) => ({ value: u.codigo, label: u.nome }))]} />
                  )}
                  <FiltroSelect name="custo" rotulo="Custo" valor={d.filtros.custo} opcoes={[{ value: "", label: "todos" }, ...CUSTO_NATUREZAS.map((n) => ({ value: n, label: CUSTO_NATUREZA_LABEL[n] }))]} />
                  {d.unidades.length > 0 && !d.filtros.unidade && (
                    <FiltroSelect name="ver" rotulo="Ver por" valor={d.filtros.ver === "unidade" ? "unidade" : ""} opcoes={[{ value: "", label: "etapa" }, { value: "unidade", label: "unidade" }]} />
                  )}
                </>
              )}
            </FormFiltros>
            {leitura && <span className="text-xs text-muted-foreground">{leitura}</span>}
          </div>
        )}
      </BarraDaTela>

      {!d ? (
        <SemObra admin={ctx.isAdmin} temObras={obras.length > 0} rota="/orcamento" />
      ) : (
        <Bloco
          titulo={comparar ? "Orçado, comprometido e pago" : "Comprometido e pago"}
          nota="em reais, sem centavos"
          acoes={comparar && <Legenda itens={LEGENDA_DO_ORCADO} />}
        >
          {d.etapas.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">Esta obra ainda não tem orçamento nem custos{filtrado ? " neste filtro" : ""}.</p>
          ) : d.porUnidade ? (
            <TabelaPorUnidade d={d} />
          ) : (
            <TabelaPorEtapa d={d} />
          )}
          <p className="text-xs text-muted-foreground">
            Comprometido é o que já foi pago mais o que está a pagar. O saldo de pedidos e contratos ainda não entra na conta.{" "}
            {comparar ? "Saldo é o orçado menos o comprometido." : `Esta obra não tem orçamento${filtrado ? " neste filtro" : ""}: por isso não há saldo nem percentual.`}
          </p>
        </Bloco>
      )}
    </>
  );
}
