import Link from "next/link";
import { BarraDaTela } from "@/components/barra-da-tela";
import { FormFiltros, SeletorDeObra } from "@/components/painel/filtros";
import { SemObra } from "@/components/painel/sem-obra";
import { requireContext } from "@/features/auth/session";
import { hojeEmSaoPaulo, mesDe, mesPorExtenso } from "@/features/dashboards/periodo";
import { Analises } from "@/features/painel/components/analises";
import { ColunasDoCaixa } from "@/features/painel/components/caixa";
import { CurvaDaObra } from "@/features/painel/components/curva";
import { CustoPorNatureza } from "@/features/painel/components/custo-por-natureza";
import { Predio } from "@/features/painel/components/predio";
import { Quadrante } from "@/features/painel/components/quadrante";
import { Resultado } from "@/features/painel/components/resultado";
import { type DadosDaObra, carregarPainelDaObra } from "@/features/painel/queries";
import { comprometido, comprometidoBps, passouDoOrcado, somar } from "@/features/resultado/calculos";
import { filtrosOrcamentoSchema } from "@/features/resultado/filtros";
import { textoDaLeitura } from "@/features/resultado/lido";
import { formatDateBR } from "@/lib/dates";
import { formatBRL, formatBRLCurto } from "@/lib/money";
import { formatPct } from "@/lib/percent";
import { comParams, umValorPorParam } from "@/lib/url";

export const metadata = { title: "Painel da obra — EVCO" };

export default async function PainelDaObraPage({ searchParams }: PageProps<"/painel-da-obra">) {
  const ctx = await requireContext();
  const hoje = hojeEmSaoPaulo();
  const { obra: obraId } = filtrosOrcamentoSchema.parse(umValorPorParam(await searchParams));
  const { obras, dados: d } = await carregarPainelDaObra(ctx, obraId, hoje);
  const leitura = d ? textoDaLeitura(d.obra.erpLidoEm) : null;

  return (
    <>
      <BarraDaTela titulo="Painel da obra" descricao="Qual é o resultado desta obra, em quatro perguntas.">
        {obras.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <FormFiltros action="/painel-da-obra" rotulo="Escolha da obra">
              <SeletorDeObra obras={obras} valor={d?.obra.id} />
            </FormFiltros>
            <span className="text-xs text-muted-foreground">
              Posição de {formatDateBR(hoje)}
              {leitura && `. ${leitura}`}
            </span>
          </div>
        )}
      </BarraDaTela>
      {d ? <Painel d={d} hoje={hoje} admin={ctx.isAdmin} /> : <SemObra admin={ctx.isAdmin} temObras={obras.length > 0} rota="/painel-da-obra" />}
    </>
  );
}

function Painel({ d, hoje, admin }: { d: DadosDaObra; hoje: string; admin: boolean }) {
  const obra = d.obra.id;
  const total = somar(d.etapas);
  const bps = comprometidoBps(total);
  const { caixa, fisico } = d;
  const datas = [d.obra.dataInicio && `De ${formatDateBR(d.obra.dataInicio)}`, d.obra.dataFimPrevista && `${d.obra.dataInicio ? "a" : "Até"} ${formatDateBR(d.obra.dataFimPrevista)}`].filter(Boolean).join(" ");

  if (d.etapas.length === 0 && d.curva.length === 0 && (caixa === null || (caixa.saldoHoje === 0 && caixa.entra === 0 && caixa.sai === 0))) {
    return (
      <p className="rounded-md border bg-card px-4 py-6 text-sm text-muted-foreground">
        Esta obra ainda não tem orçamento, custos nem receitas.{" "}
        {admin && (
          <>
            Importe uma planilha em <Link href="/importacoes" className="underline underline-offset-4">Importações</Link> ou vincule a obra ao ERP em <Link href="/admin/integracoes" className="underline underline-offset-4">Integrações</Link>.
          </>
        )}
      </p>
    );
  }

  return (
    <>
      <Resultado d={d} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Quadrante
          pergunta="Quanto a obra custa?"
          numero={total.orcado > 0 ? formatBRLCurto(total.orcado) : "Sem orçado"}
          frase={bps === null ? `${formatBRLCurto(comprometido(total))} já assumidos, sem orçamento para comparar.` : `orçado, com ${formatPct(bps, 0)} já assumido`}
          link={{ href: comParams("/orcamento", { obra }), texto: "Ver orçamento" }}
        >
          <CustoPorNatureza etapas={d.etapas} orcado={total.orcado} />
        </Quadrante>

        <Quadrante
          pergunta="Em que ponto a obra está?"
          numero={fisico ? formatPct(fisico.executado, 0) : "Sem medição"}
          frase={
            <>
              {fisico ? `executado em ${mesPorExtenso(fisico.mes)}.${fisico.previsto === null ? "" : ` O previsto era ${formatPct(fisico.previsto, 0)}.`}` : "O avanço físico ainda não foi informado."}
              {datas && ` ${datas}.`}
            </>
          }
          link={{ href: `/obras/${obra}/avanco`, texto: "Ver avanço físico" }}
        >
          {d.curva.length > 0 ? <CurvaDaObra curva={d.curva} mesAtual={mesDe(hoje)} /> : <p className="py-6 text-sm text-muted-foreground">A curva aparece quando houver avanço físico ou pagamentos.</p>}
        </Quadrante>

        <Quadrante
          pergunta="Quanto já foi assumido?"
          numero={bps === null ? formatBRLCurto(comprometido(total)) : formatPct(bps, 0)}
          alerta={passouDoOrcado(total)}
          frase={
            <>
              comprometido{bps === null ? "" : `, ${formatBRLCurto(comprometido(total))}`}. Já pago: {formatBRLCurto(total.pago)}.{" "}
              {d.obra.suprimentosLidoEm === null ? "Esta obra não traz pedidos nem contratos." : `Em pedidos e contratos: ${formatBRLCurto(total.pedidos)}.`}
            </>
          }
          link={{ href: comParams("/orcamento", { obra }), texto: "Ver por etapa" }}
        >
          <Predio etapas={d.etapas} />
        </Quadrante>

        <Quadrante
          pergunta="O dinheiro dá?"
          numero={caixa ? formatBRLCurto(caixa.saldoHoje) : "Sem receita"}
          alerta={caixa !== null && caixa.saldoHoje < 0}
          frase={caixa ? `recebido menos pago até hoje. Em 120 dias entram ${formatBRLCurto(caixa.entra)} e saem ${formatBRLCurto(caixa.sai)}.` : "Nenhum recebimento foi lançado nesta obra."}
          link={{ href: comParams("/contas-a-pagar", { obra }), texto: "Ver contas a pagar" }}
        >
          {caixa ? (
            <>
              <ColunasDoCaixa caixa={caixa} />
              <p className="text-xs text-muted-foreground">
                O saldo do banco ainda não é lido. O que está vencido conta para já.
                {total.pedidos > 0 && ` Fora desta conta: ${formatBRLCurto(total.pedidos)} de pedidos e contratos, que ainda não têm data de pagamento.`}
                {(caixa.semVencimento.entra !== 0 || caixa.semVencimento.sai !== 0) && ` Sem data e fora da conta: ${formatBRL(caixa.semVencimento.entra)} a receber e ${formatBRL(caixa.semVencimento.sai)} a pagar.`}
              </p>
            </>
          ) : (
            <p className="py-6 text-sm text-muted-foreground">A previsão do caixa aparece quando houver receitas a receber ou já recebidas.</p>
          )}
        </Quadrante>
      </div>

      <Analises analises={d.analises} obraId={obra} />
    </>
  );
}
