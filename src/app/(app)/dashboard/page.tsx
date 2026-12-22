import Link from "next/link";
import { BarraDaTela } from "@/components/barra-da-tela";
import { Bloco, Legenda, type Numero, Numeros } from "@/components/painel/bloco";
import { FiltroSelect, FormFiltros, SeletorDeEmpresa } from "@/components/painel/filtros";
import { SemObra } from "@/components/painel/sem-obra";
import { Button } from "@/components/ui/button";
import { requireContext } from "@/features/auth/session";
import { hojeEmSaoPaulo } from "@/features/dashboards/periodo";
import { PrecisamDeAtencao } from "@/features/painel/components/atencao";
import { ColunasDoOrcado } from "@/features/painel/components/colunas-do-orcado";
import { TabelaDeObras } from "@/features/painel/components/tabela-de-obras";
import { filtrosPainelGeralSchema } from "@/features/painel/filtros";
import { type PainelGeral, carregarPainelGeral } from "@/features/painel/queries";
import { type Soma, comprometido, passouDoOrcado, somarComOrcado } from "@/features/resultado/calculos";
import { LEGENDA_DO_ORCADO } from "@/features/resultado/components/barra-do-orcado";
import { textoDaLeitura } from "@/features/resultado/lido";
import { formatDateBR } from "@/lib/dates";
import type { ObraStatus } from "@/lib/domain";
import { formatBRLCurto } from "@/lib/money";
import { formatPct } from "@/lib/percent";
import { umValorPorParam } from "@/lib/url";

export const metadata = { title: "Painel geral — EVCO" };

const SITUACAO: Record<ObraStatus, string> = { planejada: "planejadas", ativa: "em andamento", pausada: "pausadas", concluida: "concluídas" };

export default async function PainelGeralPage({ searchParams }: PageProps<"/dashboard">) {
  const ctx = await requireContext();
  const hoje = hojeEmSaoPaulo();
  const p = await carregarPainelGeral(ctx, filtrosPainelGeralSchema.parse(umValorPorParam(await searchParams)), hoje);
  const { empresas, situacoes } = p.opcoes;
  const leitura = textoDaLeitura(p.lidoEm);

  return (
    <>
      <BarraDaTela
        titulo="Painel geral"
        descricao="Como estão as obras: quanto do orçado já foi assumido, que resultado cada uma vai dar e quais precisam de atenção."
        acoes={
          empresas.length > 0 ? (
            <Button asChild variant="outline" size="sm">
              <Link href="/dashboard/periodo">Análise por período</Link>
            </Button>
          ) : undefined
        }
      >
        {empresas.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <FormFiltros action="/dashboard" rotulo="Filtros do painel geral">
              <SeletorDeEmpresa empresas={empresas} valor={empresas.some((e) => e.id === p.filtros.empresa) ? p.filtros.empresa : undefined} />
              {situacoes.length > 1 && <FiltroSelect name="situacao" rotulo="Obras" valor={p.filtros.situacao} opcoes={[{ value: "", label: "todas" }, ...situacoes.map((s) => ({ value: s, label: SITUACAO[s] }))]} />}
            </FormFiltros>
            <span className="text-xs text-muted-foreground">
              Posição de {formatDateBR(hoje)}
              {leitura && `. ${leitura}`}
            </span>
          </div>
        )}
      </BarraDaTela>

      {empresas.length === 0 ? (
        <SemObra admin={ctx.isAdmin} temObras={false} rota="/dashboard" />
      ) : p.obras.length === 0 ? (
        <p className="rounded-md border bg-card px-4 py-6 text-sm text-muted-foreground">
          Nenhuma obra com esses filtros.{" "}
          <Link href="/dashboard" className="underline underline-offset-4">
            Ver todas as obras
          </Link>
        </p>
      ) : (
        <Painel p={p} />
      )}
    </>
  );
}

function Painel({ p }: { p: PainelGeral }) {
  const { obras, total, resultado } = p;
  const quantas = (n: number) => (n === 1 ? "1 obra" : `${n} obras`);
  // O percentual compara só as obras que têm orçamento: com o gasto das outras, pareceria um estouro.
  const comparavel = somarComOrcado(obras.map((o) => o.soma));
  const comOrcado = obras.filter((o) => o.soma.orcado > 0).length;
  const doOrcado = (valor: (s: Soma) => number) =>
    comparavel.orcado > 0 ? `${formatPct(Math.round((valor(comparavel) / comparavel.orcado) * 10_000), 0)} do orçado${comOrcado < obras.length ? " nas obras com orçamento" : ""}` : undefined;
  const incompletas = obras.filter((o) => o.resultado.resultado === null).length;
  const semContar = incompletas > 0 && `Sem contar ${quantas(incompletas)} sem receita ou sem orçamento`;

  const numeros: Numero[] = [
    { rotulo: "Orçado", valor: formatBRLCurto(total.orcado), detalhe: `em ${quantas(comOrcado)}${comOrcado < obras.length ? `. ${quantas(obras.length - comOrcado)} sem orçamento` : ""}` },
    { rotulo: "Comprometido", valor: formatBRLCurto(comprometido(total)), detalhe: doOrcado(comprometido), alerta: passouDoOrcado(comparavel) },
    { rotulo: "Pago", valor: formatBRLCurto(total.pago), detalhe: doOrcado((s) => s.pago) },
    {
      rotulo: "Resultado previsto",
      valor: resultado.resultado === null ? "Sem previsão" : formatBRLCurto(resultado.resultado),
      detalhe: [resultado.bps !== null && `${formatPct(resultado.bps, 1)} da receita`, semContar].filter(Boolean).join(". ") || undefined,
      alerta: resultado.resultado !== null && resultado.resultado < 0,
    },
  ];

  return (
    <>
      <Numeros rotulo="Totais das obras" itens={numeros} />

      <div className="grid gap-4 xl:grid-cols-2">
        <Bloco titulo="Quanto do orçado já foi assumido?">
          <ColunasDoOrcado obras={obras.map((o) => ({ id: o.obra.id, codigo: o.obra.codigo, nome: o.obra.nome, soma: o.soma }))} />
          <Legenda itens={LEGENDA_DO_ORCADO} />
        </Bloco>
        <Bloco titulo="Precisam de atenção">
          <PrecisamDeAtencao obras={obras} />
        </Bloco>
      </div>

      <Bloco titulo="Resultado por obra" nota="em milhares de reais">
        <TabelaDeObras obras={obras} total={total} resultado={resultado} comEmpresa={new Set(obras.map((o) => o.obra.empresaId)).size > 1} />
        <p className="text-xs text-muted-foreground">
          Executado e previsto são do último mês medido de cada obra. Comprometido é o que já foi pago mais o que está a pagar; pedidos e contratos ainda não entram. Custo no fim: em cada etapa, o maior entre o orçado e o comprometido;
          na obra concluída, o que ela gastou. Resultado previsto: a receita da obra menos o custo no fim.
        </p>
      </Bloco>
    </>
  );
}
