import { type SQL, sql } from "drizzle-orm";
import type { AppContext } from "@/features/auth/context";
import { type ComparativoMes, compararAvanco } from "@/features/avanco/comparativo";
import type { Mes } from "@/features/dashboards/periodo";
import { type Recorte, comBase, daCarteira } from "@/features/resultado/base";
import { type LinhaEtapa, type Soma, somar } from "@/features/resultado/calculos";
import { type ObraEscolhida, escolherObra, obrasVisiveis, somasPorEtapa } from "@/features/resultado/queries";
import { OBRA_STATUS, type ObraStatus } from "@/lib/domain";
import { avancoFisico, compromisso, lancamento } from "@/server/db/schema";
import { type Tx, withScope } from "@/server/db/scope";
import { type Analise, type ComprasDaObra, SEM_COMPRAS, analisarObra } from "./analises";
import {
  type CaixaPrevisto,
  type MovimentoPrevisto,
  type PontoDaCurva,
  type Receita,
  type ResultadoPrevisto,
  type SituacaoFisica,
  montarCurva,
  preverCaixa,
  resultadoPrevisto,
  situacaoFisica,
  somarResultados,
} from "./calculos";
import type { FiltrosPainelGeral } from "./filtros";

const n = (v: unknown): number => Number(v ?? 0);
const linhasDe = async <T>(tx: Tx, consulta: SQL) => (await tx.execute(consulta)).rows as T[];

type Posicao = {
  obra: ObraEscolhida;
  etapas: LinhaEtapa[];
  receita: Receita;
  avanco: ComparativoMes[];
  fisico: SituacaoFisica | null;
  /** null = nenhuma entrada de dinheiro lançada: só com os custos, a previsão diria que falta tudo. */
  caixa: CaixaPrevisto | null;
  analises: Analise[];
};

type Movimento = { obra_id: string; tipo: string; situacao: string; vencimento: string | null; operacional: string; caixa: string };

/**
 * A posição de hoje de cada obra. O Painel da obra detalha uma e o Painel geral põe todas lado a lado: a
 * leitura e a conta são as mesmas, para o número não mudar de uma tela para a outra.
 */
async function lerPosicoes(tx: Tx, ctx: AppContext, obras: readonly ObraEscolhida[], r: Pick<Recorte, "empresaId" | "obraId">, hoje: string): Promise<Posicao[]> {
  const etapas = Map.groupBy(await somasPorEtapa(tx, ctx, r), (e) => e.obraId);

  // Receita e caixa olham os lançamentos direto: entram os dois tipos e todas as classes.
  const movimentos = Map.groupBy(
    await linhasDe<Movimento>(
      tx,
      sql`select obra_id, tipo, situacao, to_char(case when situacao = 'a_realizar' then data_vencimento end, 'YYYY-MM-DD') as vencimento,
          coalesce(sum(valor_centavos) filter (where classe = 'operacional'), 0)::bigint as operacional,
          coalesce(sum(valor_centavos) filter (where movimenta_caixa), 0)::bigint as caixa
        from ${lancamento} where ${daCarteira(ctx, r, lancamento)} group by 1, 2, 3, 4`,
    ),
    (m) => m.obra_id,
  );

  const avancos = Map.groupBy(
    await tx
      .select({ obraId: avancoFisico.obraId, competencia: avancoFisico.competencia, tipo: avancoFisico.tipo, versao: avancoFisico.versao, pctMesBps: avancoFisico.pctMesBps, pctAcumBps: avancoFisico.pctAcumBps })
      .from(avancoFisico)
      .where(daCarteira(ctx, r, avancoFisico)),
    (a) => a.obraId,
  );

  const compras = new Map(
    (
      await linhasDe<{ obra_id: string; duvida: string; atrasados: number; atraso: string }>(
        tx,
        sql`select obra_id, sum(duvida_centavos)::bigint as duvida, (count(*) filter (where atrasado and saldo_centavos > 0))::int as atrasados,
            coalesce(sum(saldo_centavos) filter (where atrasado), 0)::bigint as atraso
          from ${compromisso} where ${daCarteira(ctx, r, compromisso)} group by obra_id`,
      )
    ).map((c): [string, ComprasDaObra] => [c.obra_id, { emDuvida: n(c.duvida), atrasados: c.atrasados, porEntregar: n(c.atraso) }]),
  );

  return obras.map((obra) => {
    const daObra = movimentos.get(obra.id) ?? [];
    const total = (tipo: string, situacao: string, campo: "operacional" | "caixa") =>
      daObra.filter((m) => m.tipo === tipo && m.situacao === situacao).reduce((s, m) => s + n(m[campo]), 0);
    const previstos: MovimentoPrevisto[] = daObra
      .filter((m) => m.situacao === "a_realizar")
      .map((m) => ({ vencimento: m.vencimento, entra: m.tipo === "receita" ? n(m.caixa) : 0, sai: m.tipo === "custo" ? n(m.caixa) : 0 }));

    const linhas = etapas.get(obra.id) ?? [];
    const avanco = compararAvanco(avancos.get(obra.id) ?? []);
    const fisico = situacaoFisica(avanco);
    const temEntrada = daObra.some((m) => m.tipo === "receita" && n(m.caixa) !== 0);
    const caixa = temEntrada ? preverCaixa(total("receita", "realizado", "caixa") - total("custo", "realizado", "caixa"), previstos, hoje) : null;
    const vencidas = previstos.filter((m) => m.vencimento !== null && m.vencimento < hoje).reduce((s, m) => s + m.sai, 0);
    return {
      obra,
      etapas: linhas,
      receita: { contratada: obra.receitaContratadaCentavos, recebida: total("receita", "realizado", "operacional"), aReceber: total("receita", "a_realizar", "operacional") },
      avanco,
      fisico,
      caixa,
      analises: analisarObra({ etapas: linhas, fisico, caixa, vencidas, compras: compras.get(obra.id) ?? SEM_COMPRAS }),
    };
  });
}

// ---------- Painel da obra ----------

export type DadosDaObra = Omit<Posicao, "avanco"> & { curva: PontoDaCurva[] };

export type PainelDaObra = { hoje: string; obras: ObraEscolhida[]; dados: DadosDaObra | null };

/** Tudo o que o Painel da obra mostra, na posição de hoje. `dados` null = não há obra para este usuário. */
export async function carregarPainelDaObra(ctx: AppContext, obraId: string | undefined, hoje: string): Promise<PainelDaObra> {
  return withScope(ctx, async (tx) => {
    const obras = await obrasVisiveis(tx, ctx);
    const obra = escolherObra(obras, obraId);
    if (!obra) return { hoje, obras, dados: null };

    const [posicao] = await lerPosicoes(tx, ctx, [obra], { obraId: obra.id }, hoje);
    const { avanco, ...dados } = posicao!;
    const pagoPorMes = await linhasDe<{ mes: Mes; valor: string }>(
      tx,
      sql`${comBase(ctx, { obraId: obra.id })} select to_char(pago_em, 'YYYY-MM') as mes, sum(valor)::bigint as valor
        from fatia where situacao = 'realizado' and classe = 'operacional' group by 1`,
    );
    const curva = montarCurva({ avanco, pagoPorMes: pagoPorMes.map((p) => ({ mes: p.mes, valor: n(p.valor) })), orcado: somar(dados.etapas).orcado, inicio: obra.dataInicio, fim: obra.dataFimPrevista, hoje });
    return { hoje, obras, dados: { ...dados, curva } };
  });
}

// ---------- Painel geral ----------

export type ObraNoPainel = {
  obra: ObraEscolhida;
  soma: Soma;
  fisico: SituacaoFisica | null;
  resultado: ResultadoPrevisto;
  alertas: Analise[];
};

export type PainelGeral = {
  filtros: FiltrosPainelGeral;
  /** O que há para escolher: só o que o usuário enxerga. */
  opcoes: { empresas: { id: string; nome: string }[]; situacoes: ObraStatus[] };
  obras: ObraNoPainel[];
  total: Soma;
  /** Só das obras com receita e custo previsto (ver `somarResultados`). */
  resultado: ResultadoPrevisto;
  /** A leitura mais antiga entre as obras da tela: o painel é tão atual quanto a obra menos atual. */
  lidoEm: Date | null;
};

/** As obras lado a lado, na posição de hoje. */
export async function carregarPainelGeral(ctx: AppContext, filtros: FiltrosPainelGeral, hoje: string): Promise<PainelGeral> {
  return withScope(ctx, async (tx) => {
    const visiveis = await obrasVisiveis(tx, ctx);
    const escolhidas = visiveis.filter((o) => (!filtros.empresa || o.empresaId === filtros.empresa) && (!filtros.situacao || o.status === filtros.situacao));
    const posicoes = escolhidas.length === 0 ? [] : await lerPosicoes(tx, ctx, escolhidas, { empresaId: filtros.empresa }, hoje);
    const obras = posicoes.map((p) => ({
      obra: p.obra,
      soma: somar(p.etapas),
      fisico: p.fisico,
      resultado: resultadoPrevisto(p.receita, p.etapas, p.obra.status),
      alertas: p.analises.filter((a) => a.tom === "alerta"),
    }));
    const leituras = escolhidas.flatMap((o) => (o.erpLidoEm ? [o.erpLidoEm.getTime()] : []));
    return {
      filtros,
      opcoes: {
        empresas: [...new Map(visiveis.map((o) => [o.empresaId, o.empresaNome]))].map(([id, nome]) => ({ id, nome })),
        situacoes: OBRA_STATUS.filter((s) => visiveis.some((o) => o.status === s)),
      },
      obras,
      total: somar(obras.map((o) => o.soma)),
      resultado: somarResultados(obras.map((o) => o.resultado)),
      lidoEm: leituras.length > 0 ? new Date(Math.min(...leituras)) : null,
    };
  });
}
