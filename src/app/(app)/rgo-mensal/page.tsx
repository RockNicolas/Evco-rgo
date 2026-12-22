import Link from "next/link";
import { BarraDaTela } from "@/components/barra-da-tela";
import { Bloco, Legenda } from "@/components/painel/bloco";
import { Colunas } from "@/components/painel/colunas";
import { FiltroSelect, FormFiltros, SeletorDeObra } from "@/components/painel/filtros";
import { SemObra } from "@/components/painel/sem-obra";
import { can } from "@/features/auth/policies";
import { requireContext } from "@/features/auth/session";
import { FAIXAS_VENCIMENTO, rotuloDaColuna } from "@/features/dashboards/faixas";
import { adicionarMeses, hojeEmSaoPaulo, mesDe, mesPorExtenso, primeiroDiaDoMes } from "@/features/dashboards/periodo";
import { ExportarBotoes } from "@/features/exportacoes/components/exportar-botoes";
import { acimaDoOrcado } from "@/features/resultado/calculos";
import { barrasDeInsumo, quadroFinanceiro, quadroTecnico } from "@/features/rgo/calculos";
import { EditarComentario, FecharMes, ReabrirMes } from "@/features/rgo/components/fechamento";
import { Insumos } from "@/features/rgo/components/insumos";
import { Meses } from "@/features/rgo/components/meses";
import { Quadro } from "@/features/rgo/components/quadro";
import { RetratoDaObra } from "@/features/rgo/components/retrato";
import { filtrosRgoSchema } from "@/features/rgo/filtros";
import { type RgoDoMes, carregarRgo } from "@/features/rgo/queries";
import { nomeDoMes, observacoesDoRgo, semEtapaAcima, situacaoDoRgo, textoDoExcesso, tituloDoRgo, unidadeDoRgo } from "@/features/rgo/textos";
import { formatDateBR } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { umValorPorParam } from "@/lib/url";
import { Vazio } from "@/components/vazio";

export const metadata = { title: "RGO mensal — EVCO" };

const ROTA = "/rgo-mensal";

export default async function RgoMensalPage({ searchParams }: PageProps<"/rgo-mensal">) {
  const ctx = await requireContext();
  const hoje = hojeEmSaoPaulo();
  const { obras, obra, rgo } = await carregarRgo(ctx, filtrosRgoSchema.parse(umValorPorParam(await searchParams)), hoje);
  const anos = [...new Set(rgo?.meses.map((m) => m.mes.slice(0, 4)))];

  return (
    <>
      <BarraDaTela titulo="RGO mensal" descricao="Como a obra fechou o mês, comparado com o mês anterior.">
        {obras.length > 0 && (
          <FormFiltros action={ROTA} rotulo="Obra e ano">
            <SeletorDeObra obras={obras} valor={obra?.id} />
            {anos.length > 1 && <FiltroSelect name="ano" rotulo="Ano" valor={rgo?.mes.slice(0, 4)} opcoes={anos.map((a) => ({ value: a, label: a }))} />}
          </FormFiltros>
        )}
      </BarraDaTela>
      {!obra ? (
        <SemObra admin={ctx.isAdmin} temObras={obras.length > 0} rota={ROTA} perfil={ctx.perfil} />
      ) : !rgo ? (
        <p className="rounded-2xl border border-linha bg-card shadow-bloco px-4 py-6 text-sm text-muted-foreground">
          Esta obra ainda não começou{obra.dataInicio && `: o início está marcado para ${formatDateBR(obra.dataInicio)}`}. O primeiro RGO abre no mês em que ela começar.
        </p>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[10.5rem_minmax(0,1fr)]">
          <Bloco titulo="Meses" className="px-2.5 [&>div:first-child]:-mx-2.5">
            <Meses rota={ROTA} obra={obra.id} mes={rgo.mes} meses={rgo.meses} />
            {ctx.isAdmin &&
              (rgo.aFechar ? (
                <FecharMes key={rgo.aFechar.mes} obra={obra.id} mes={rgo.aFechar.mes} aberto={rgo.mes} avisos={rgo.aFechar.avisos} rota={ROTA} />
              ) : (
                rgo.meses.at(-1)!.mes === mesDe(hoje) && (
                  <p className="px-2 text-xs text-muted-foreground">
                    {nomeDoMes(mesDe(hoje))} pode ser fechado a partir de {formatDateBR(primeiroDiaDoMes(adicionarMeses(mesDe(hoje), 1)))}.
                  </p>
                )
              ))}
          </Bloco>
          <Relatorio r={rgo} hoje={hoje} admin={ctx.isAdmin} exportar={can(ctx, "exportar", "relatorio")} />
        </div>
      )}
    </>
  );
}

function Relatorio({ r, hoje, admin, exportar }: { r: RgoDoMes; hoje: string; admin: boolean; exportar: boolean }) {
  const { foto, mes, fechamento } = r;
  const obra = r.obra.id;
  const tecnico = quadroTecnico(mes, foto, r.anterior);
  const financeiro = quadroFinanceiro(foto, r.anterior);
  const unidade = unidadeDoRgo();
  const colunas = { mes: nomeDoMes(mes), anterior: r.anterior && nomeDoMes(r.anterior.mes), unidade };
  const estouros = acimaDoOrcado(foto.etapas);
  const semNada = foto.etapas.length === 0 && !foto.caixa.temEntrada && foto.fisico === null;

  return (
    <Bloco className="@container gap-5 lg:px-6 lg:py-5">
      <header className="flex flex-col gap-x-6 gap-y-3 md:flex-row md:items-start md:justify-between">
        <div className="grid min-w-0 gap-0.5">
          <h2 className="text-xl leading-tight font-semibold md:text-2xl">{tituloDoRgo(mes)}</h2>
          <p className="text-sm text-muted-foreground">
            {r.obra.nome}. {situacaoDoRgo(r, hoje)}
          </p>
        </div>
        {exportar && !semNada && <ExportarBotoes rota="/api/exportacoes/rgo-mensal" params={{ obra, mes }} />}
      </header>

      {semNada ? (
        <p className="text-sm text-muted-foreground">
          Esta obra ainda não tem orçamento, custos, receitas nem medições.{" "}
          {admin && (
            <>
              Importe uma planilha em <Link href="/importacoes" className="underline underline-offset-4">Importações</Link> ou vincule a obra ao ERP em <Link href="/integracoes" className="underline underline-offset-4">Integrações</Link>.
            </>
          )}
        </p>
      ) : (
        <>
          <RetratoDaObra foto={foto} obraId={obra} />
          {/* Lado a lado só quando os valores com centavos cabem inteiros em cada metade. */}
          <div className="grid gap-x-8 gap-y-8 @min-[50rem]:grid-cols-2">
            <div className="grid min-w-0 content-start gap-6">
              <Quadro titulo="Gestão técnica" linhas={tecnico} {...colunas} />
              <Parte titulo="Comprometido por tipo de insumo" nota={unidade.rotulo}>
                <Insumos barras={barrasDeInsumo(foto)} unidade={unidade} />
              </Parte>
              <Parte titulo="Acima do orçado">
                {estouros.length > 0 ? (
                  <ul className="grid gap-1 text-sm">
                    {estouros.map((e) => (
                      <li key={`${e.natureza}:${e.etapaId}`} className="flex items-baseline justify-between gap-4 border-b pb-1">
                        <span>{e.nome}</span>
                        <strong className="font-semibold whitespace-nowrap text-destructive tabular-nums" title={formatBRL(e.excesso)}>
                          {textoDoExcesso(e)}
                        </strong>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">{semEtapaAcima(foto)}</p>
                )}
              </Parte>
            </div>

            <div className="grid min-w-0 content-start gap-6">
              <Quadro titulo="Gestão financeira" linhas={financeiro} {...colunas} />
              <Parte titulo="A pagar por prazo" nota={`em dias a partir de ${formatDateBR(foto.ate)}`}>
                {foto.prazos.faixas.some((x) => x.comNota !== 0 || x.previsao !== 0) ? (
                  <>
                    <Colunas
                      estreita
                      rotulo="Contas a pagar por prazo"
                      colunas={foto.prazos.faixas.map((x) => {
                        const { rotulo } = FAIXAS_VENCIMENTO.find((f) => f.id === x.faixa)!;
                        return {
                          chave: x.faixa,
                          rotulo: rotuloDaColuna({ faixa: x.faixa, rotulo }),
                          nome: rotulo,
                          alerta: x.faixa === "vencidas",
                          partes: [
                            { cor: "aPagar", nome: "Com nota", valor: x.comNota },
                            { cor: "previsao", nome: "Previsão", valor: x.previsao },
                          ],
                        };
                      })}
                    />
                    <Legenda itens={[["aPagar", "Com nota"], ["previsao", "Previsão, sem nota"]]} />
                  </>
                ) : (
                  <Vazio>Nenhuma conta a pagar com vencimento marcado.</Vazio>
                )}
                {foto.prazos.semVencimento !== 0 && <p className="text-xs text-muted-foreground">Fora do gráfico: {formatBRL(foto.prazos.semVencimento)} sem data de vencimento.</p>}
              </Parte>
            </div>
          </div>
        </>
      )}

      {fechamento && (fechamento.comentario || admin) && (
        <Parte titulo="Comentário da obra" className="border-t pt-4">
          {fechamento.comentario ? <p className="max-w-prose text-sm whitespace-pre-line">{fechamento.comentario}</p> : <p className="text-sm text-muted-foreground">Nenhum comentário em {mesPorExtenso(mes)}.</p>}
          {admin && (
            <div className="flex flex-wrap gap-2 pt-1">
              <EditarComentario key={mes} obra={obra} mes={mes} comentario={fechamento.comentario} />
              {r.podeReabrir && <ReabrirMes obra={obra} mes={mes} />}
            </div>
          )}
        </Parte>
      )}

      {!semNada && (
        <ul className="grid gap-1 border-t pt-3 text-xs text-muted-foreground">
          {observacoesDoRgo(r).map((o) => (
            <li key={o}>{o}</li>
          ))}
        </ul>
      )}
    </Bloco>
  );
}

function Parte({ titulo, nota, className, children }: { titulo: string; nota?: string; className?: string; children: React.ReactNode }) {
  return (
    <section className={className}>
      <h3 className="mb-2 text-sm font-semibold">
        {titulo}
        {nota && <span className="ml-2 font-sans text-xs font-normal text-muted-foreground">{nota}</span>}
      </h3>
      <div className="grid gap-2">{children}</div>
    </section>
  );
}
