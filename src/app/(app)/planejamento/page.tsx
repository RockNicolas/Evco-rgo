import Link from "next/link";
import { BarraDaTela } from "@/components/barra-da-tela";
import { Bloco, Numeros } from "@/components/painel/bloco";
import { FiltroSelect, FormFiltros, SeletorDeObra } from "@/components/painel/filtros";
import { SemObra } from "@/components/painel/sem-obra";
import { Vazio } from "@/components/vazio";
import { requireContext } from "@/features/auth/session";
import { hojeEmSaoPaulo, mesDe, mesPorExtenso } from "@/features/dashboards/periodo";
import { estaAtrasada } from "@/features/painel/calculos";
import { CurvaDaObra } from "@/features/painel/components/curva";
import { EtapasNoPrazo } from "@/features/planejamento/etapas";
import { type DadosDoPlanejamento, carregarPlanejamento, filtrosPlanejamentoSchema } from "@/features/planejamento/queries";
import { textoDaLeitura } from "@/features/resultado/lido";
import { formatDateBR } from "@/lib/dates";
import { formatPct } from "@/lib/percent";
import { umValorPorParam } from "@/lib/url";

export const metadata = { title: "Planejamento — EVCO" };

export default async function PlanejamentoPage({ searchParams }: PageProps<"/planejamento">) {
  const ctx = await requireContext();
  const hoje = hojeEmSaoPaulo();
  const { obras, dados: d } = await carregarPlanejamento(ctx, filtrosPlanejamentoSchema.parse(umValorPorParam(await searchParams)), hoje);
  const leitura = d ? textoDaLeitura(d.obra.erpLidoEm) : null;

  return (
    <>
      <BarraDaTela titulo="Planejamento" descricao="A obra está no prazo? O previsto ao lado do executado, mês a mês e etapa por etapa.">
        {obras.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <FormFiltros action="/planejamento" rotulo="Escolha da obra">
              <SeletorDeObra obras={obras} valor={d?.obra.id} />
              {d && d.unidades.length > 0 && <FiltroSelect name="unidade" rotulo="Unidade" valor={d.unidade} opcoes={[{ value: "", label: "todas" }, ...d.unidades.map((u) => ({ value: u.codigo, label: u.nome }))]} />}
              {d && d.versoes.length > 1 && <FiltroSelect name="versao" rotulo="Versão" valor={String(d.versao)} opcoes={d.versoes.map((v) => ({ value: String(v), label: v === d.versoes[0] ? `${v} (inicial)` : String(v) }))} />}
            </FormFiltros>
            {leitura && <span className="text-xs text-muted-foreground">{leitura}</span>}
          </div>
        )}
      </BarraDaTela>
      {d ? <Planejamento d={d} hoje={hoje} admin={ctx.isAdmin} /> : <SemObra admin={ctx.isAdmin} temObras={obras.length > 0} rota="/planejamento" perfil={ctx.perfil} />}
    </>
  );
}

const pontos = (bps: number) => `${bps > 0 ? "+" : ""}${(bps / 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} pontos`;

function Planejamento({ d, hoje, admin }: { d: DadosDoPlanejamento; hoje: string; admin: boolean }) {
  const { fisico, obra } = d;
  const quando = fisico ? ` em ${mesPorExtenso(fisico.mes)}` : "";
  const data = (v: string | null) => (v && formatDateBR(v)) || "Sem data";

  return (
    <>
      <Numeros
        rotulo="Prazo da obra"
        itens={[
          { rotulo: "Início", valor: data(obra.dataInicio) },
          { rotulo: "Término previsto", valor: data(obra.dataFimPrevista) },
          { rotulo: `Executado${quando}`, valor: fisico ? formatPct(fisico.executado, 0) : "Sem medição", detalhe: fisico && fisico.previsto !== null ? `Previsto: ${formatPct(fisico.previsto, 0)}` : undefined },
          {
            rotulo: "Diferença",
            valor: fisico && fisico.previsto !== null ? pontos(fisico.executado - fisico.previsto) : "Sem comparação",
            detalhe: estaAtrasada(fisico) ? "Obra atrás do previsto" : undefined,
            alerta: estaAtrasada(fisico),
          },
        ]}
      />

      <Bloco titulo="Físico e financeiro" nota="acumulado até cada mês">
        {d.curva.length > 0 ? (
          <CurvaDaObra curva={d.curva} mesAtual={mesDe(hoje)} className="h-64" />
        ) : (
          <Vazio>
            A curva aparece quando houver avanço físico ou pagamentos.
            {admin && (
              <>
                {" "}
                <Link href={`/obras/${obra.id}/avanco`} className="underline underline-offset-4">Lançar o avanço físico</Link>
              </>
            )}
          </Vazio>
        )}
      </Bloco>

      <Bloco titulo="Etapas" nota="contorno: previsto; cheio: executado, na última leitura">
        {d.etapas.length > 0 ? <EtapasNoPrazo etapas={d.etapas} /> : <Vazio>Esta obra não tem o planejamento por item. Ele vem do ERP junto com o orçamento.</Vazio>}
      </Bloco>
    </>
  );
}
