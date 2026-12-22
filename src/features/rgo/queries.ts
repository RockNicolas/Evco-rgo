import { type SQL, and, asc, eq, inArray, sql } from "drizzle-orm";
import type { AppContext } from "@/features/auth/context";
import { visivelPorObra } from "@/features/auth/scope-filters";
import { type ComparativoMes, compararAvanco } from "@/features/avanco/comparativo";
import { type Mes, adicionarMeses, mesDe, primeiroDiaDoMes, ultimoDiaDoMes } from "@/features/dashboards/periodo";
import { sincronizandoObra } from "@/features/integracoes/andamento";
import { situacaoFisica } from "@/features/painel/calculos";
import { comBase, daCarteira } from "@/features/resultado/base";
import { type ObraEscolhida, escolherObra, obrasVisiveis } from "@/features/resultado/queries";
import { avancoFisico, compromisso, lancamento, rgoMensal, solicitacaoCompra } from "@/server/db/schema";
import { type Tx, withScope } from "@/server/db/scope";
import { type Comparacao, type Pedaco, fisicoDoMes, montarFoto } from "./calculos";
import type { FiltrosRgo } from "./filtros";
import { type Foto, type FotoV2, guardadoSchema } from "./foto";
import { type MesesDoRgo, type Vida, conferirAntesDeFechar, escolherMes, mesesDoRgo } from "./meses";

const n = (v: unknown): number => Number(v ?? 0);
const linhasDe = async <T>(tx: Tx, consulta: SQL) => (await tx.execute(consulta)).rows as T[];

export type PosicaoDoMes = {
  foto: Foto;
  /** Notas, pedidos e contratos que já chegaram com data de depois do mês: entram no seguinte. */
  depois: number;
};

/** Até quando o mês conta: o fim dele ou, no que está em andamento, hoje. */
const ultimoDia = (mes: Mes, hoje: string): string => (mes >= mesDe(hoje) ? hoje : ultimoDiaDoMes(mes));

/**
 * A posição da obra no fim de um mês. No mês em andamento é a de hoje, igual à do Painel da obra. No que já terminou
 * entra o que tem data até o último dia dele:
 *
 * - pagamento de depois ainda estava a pagar;
 * - nota de depois fica para o mês seguinte, menos a que saiu de um pedido ou contrato: no fim do mês ela ainda era
 *   pedido ou contrato, e tirá-la faria o comprometido encolher a cada entrega;
 * - pedido ou contrato feito depois também fica para o mês seguinte.
 *
 * Previsão, conta com data futura e orçado não dizem quando foram conhecidos: valem como estão na hora da leitura.
 * Custo e caixa vêm numa consulta só: uma sincronização no meio não deixa a foto pela metade.
 */
export async function lerPedacos(tx: Tx, ctx: AppContext, obra: ObraEscolhida, mes: Mes, hoje: string): Promise<Pedaco[]> {
  const emAndamento = mes >= mesDe(hoje);
  const ate = ultimoDia(mes, hoje);
  const daObra = { obraId: obra.id };
  const ateOFim = (dia: SQL): SQL => (emAndamento ? sql`true` : sql`${dia} <= ${ate}::date`);
  const jaMovimentado = sql`situacao = 'realizado' and ${ateOFim(sql`coalesce(data_liquidacao, data_competencia)`)}`;

  const linhas = await linhasDe<{ parte: Pedaco["parte"]; etapa_id: string | null; codigo: string | null; nome: string | null; natureza: Pedaco["natureza"]; grupo: Pedaco["grupo"]; vencimento: string | null; valor: string }>(
    tx,
    sql`${comBase(ctx, daObra)},
      custo as (
        select case
            when situacao = 'realizado' and ${ateOFim(sql`pago_em`)} then 'pago'
            when situacao = 'a_realizar' and is_previsao then 'previsao'
            when ${ateOFim(sql`competencia`)} or competencia > ${hoje}::date then 'nota'
            when ${obra.suprimentosLidoEm !== null} and modulo in ('AC', 'ME') then 'pedidos'
            else 'depois'
          end as parte, etapa_id, etapa_codigo, etapa_nome, natureza, grupo, vencimento, valor
        from fatia where classe = 'operacional'
        union all
        select case when data is null or ${ateOFim(sql`data`)} then 'pedidos' else 'depois' end, etapa_id, etapa_codigo, etapa_nome, natureza, null, null, valor
        from compra where valor <> 0
        union all
        select 'orcado', etapa_id, etapa_codigo, etapa_nome, natureza, null, null, valor from orcada
      )
      select parte, etapa_id, max(etapa_codigo) as codigo, max(etapa_nome) as nome, natureza, grupo,
        to_char(case when parte in ('nota', 'previsao') then vencimento end, 'YYYY-MM-DD') as vencimento, sum(valor)::bigint as valor
      from custo group by parte, etapa_id, natureza, grupo, case when parte in ('nota', 'previsao') then vencimento end
      union all
      select case
          when not (${jaMovimentado}) then 'a_receber'
          when classe = 'aporte' then 'aportes'
          when classe = 'adiantamento' then 'adiantamentos'
          when classe = 'devolucao_socio' then 'devolucao'
          else 'recebido'
        end, null, null, null, null, null, null,
        sum(case when (tipo = 'receita') = (classe <> 'devolucao_socio') then valor_centavos else -valor_centavos end)::bigint
      from ${lancamento}
      where movimenta_caixa and (tipo = 'receita' or (classe <> 'operacional' and ${jaMovimentado})) and ${daCarteira(ctx, daObra, lancamento)}
      group by 1`,
  );
  return linhas.map((l) => ({ parte: l.parte, etapaId: l.etapa_id, codigo: l.codigo, nome: l.nome, natureza: l.natureza, grupo: l.grupo, vencimento: l.vencimento, valor: n(l.valor) }));
}

export async function lerPosicaoDoMes(tx: Tx, ctx: AppContext, obra: ObraEscolhida, mes: Mes, avanco: readonly ComparativoMes[], hoje: string): Promise<PosicaoDoMes> {
  const pedacos = await lerPedacos(tx, ctx, obra, mes, hoje);
  const { foto, depois } = montarFoto({ ate: ultimoDia(mes, hoje), pedacos, fisico: fisicoDoMes(avanco, mes), comPedidos: obra.suprimentosLidoEm !== null, erpLidoEm: obra.erpLidoEm });
  return { foto: { ...foto, ...(await lerRetrato(tx, ctx, obra, mes, hoje, foto)) }, depois };
}

/** Datas, receita, custo sem item e suprimentos: o retrato que a versão 2 da foto guarda junto. */
async function lerRetrato(tx: Tx, ctx: AppContext, obra: ObraEscolhida, mes: Mes, hoje: string, foto: Foto): Promise<Pick<FotoV2, "obra" | "receita" | "apropriacao" | "suprimentos">> {
  const emAndamento = mes >= mesDe(hoje);
  const ate = ultimoDia(mes, hoje);
  const daObra = { obraId: obra.id };
  const jaRecebido = emAndamento
    ? sql`situacao = 'realizado'`
    : sql`situacao = 'realizado' and coalesce(data_liquidacao, data_competencia) <= ${ate}::date`;
  const noMes = emAndamento ? sql`true` : sql`data_competencia <= ${ate}::date or data_competencia > ${hoje}::date`;

  const [receita] = await linhasDe<{ recebida: string; a_receber: string }>(
    tx,
    sql`select
        coalesce(sum(case when ${jaRecebido} then valor_centavos else 0 end), 0)::bigint as recebida,
        coalesce(sum(case when not (${jaRecebido}) and (${noMes}) then valor_centavos else 0 end), 0)::bigint as a_receber
      from ${lancamento}
      where tipo = 'receita' and classe = 'operacional' and ${daCarteira(ctx, daObra, lancamento)}`,
  );

  // Mesma regra de `lerPedacos`: no mês que já terminou, o que foi pago depois ainda era custo em aberto.
  const noCustoDoMes = emAndamento
    ? sql`true`
    : sql`(situacao = 'realizado' and pago_em <= ${ate}::date)
        or (situacao = 'a_realizar' and is_previsao)
        or competencia <= ${ate}::date
        or competencia > ${hoje}::date`;
  const [semItem] = await linhasDe<{ valor: string }>(
    tx,
    sql`${comBase(ctx, daObra)}
      select coalesce(sum(valor), 0)::bigint as valor from fatia
      where classe = 'operacional' and linha like 'c:%' and (${noCustoDoMes})`,
  );

  const semEtapa = foto.etapas.filter((e) => e.etapaId === null).reduce((s, e) => s + e.pago + e.aPagar + e.pedidos, 0);
  let suprimentos: FotoV2["suprimentos"] = null;
  if (obra.suprimentosLidoEm !== null) {
    const [compras] = await linhasDe<{ pedidos: number; falta_ped: string; atras_ped: number; contratos: number; falta_con: string; atras_con: number; entra: string }>(
      tx,
      sql`select
          (count(*) filter (where tipo = 'pedido'))::int as pedidos,
          coalesce(sum(saldo_centavos) filter (where tipo = 'pedido'), 0)::bigint as falta_ped,
          (count(*) filter (where tipo = 'pedido' and atrasado and saldo_centavos > 0))::int as atras_ped,
          (count(*) filter (where tipo = 'contrato'))::int as contratos,
          coalesce(sum(saldo_centavos) filter (where tipo = 'contrato'), 0)::bigint as falta_con,
          (count(*) filter (where tipo = 'contrato' and atrasado and saldo_centavos > 0))::int as atras_con,
          coalesce(sum(conta_centavos), 0)::bigint as entra
        from ${compromisso} where ${daCarteira(ctx, daObra, compromisso)}`,
    );
    const [sol] = await linhasDe<{ estimado: string }>(
      tx,
      sql`select coalesce(sum(estimado_centavos), 0)::bigint as estimado from ${solicitacaoCompra} where ${daCarteira(ctx, daObra, solicitacaoCompra)}`,
    );
    suprimentos = {
      solicitado: n(sol?.estimado),
      pedidos: { quantidade: compras?.pedidos ?? 0, falta: n(compras?.falta_ped), atrasados: compras?.atras_ped ?? 0 },
      contratos: { quantidade: compras?.contratos ?? 0, falta: n(compras?.falta_con), atrasados: compras?.atras_con ?? 0 },
      entra: n(compras?.entra),
    };
  }

  return {
    obra: { dataInicio: obra.dataInicio, dataFimPrevista: obra.dataFimPrevista, status: obra.status },
    receita: { contratada: obra.receitaContratadaCentavos, recebida: n(receita?.recebida), aReceber: n(receita?.a_receber) },
    apropriacao: { semEtapa, semItem: n(semItem?.valor) },
    suprimentos,
  };
}

export async function lerAvanco(tx: Tx, ctx: AppContext, obraId: string): Promise<ComparativoMes[]> {
  return compararAvanco(
    await tx
      .select({ competencia: avancoFisico.competencia, tipo: avancoFisico.tipo, versao: avancoFisico.versao, pctMesBps: avancoFisico.pctMesBps, pctAcumBps: avancoFisico.pctAcumBps })
      .from(avancoFisico)
      .where(daCarteira(ctx, { obraId }, avancoFisico)),
  );
}

export type Fechamento = { mes: Mes; em: Date; por: string; comentario: string | null };

const daObra = (ctx: AppContext, obraId: string) => and(eq(rgoMensal.obraId, obraId), visivelPorObra(ctx, rgoMensal));

async function vidaDaObra(tx: Tx, obra: ObraEscolhida): Promise<Vida> {
  const { dataCompetencia, dataLiquidacao } = lancamento;
  const [l] = await tx
    .select({
      primeiro: sql<string | null>`to_char(least(min(${dataCompetencia}), min(${dataLiquidacao})), 'YYYY-MM')`,
      ultimo: sql<string | null>`to_char(greatest(max(${dataCompetencia}), max(${dataLiquidacao})), 'YYYY-MM')`,
    })
    .from(lancamento)
    .where(eq(lancamento.obraId, obra.id));
  const [inicio = null] = [obra.dataInicio && mesDe(obra.dataInicio), l?.primeiro].filter((m) => m !== null && m !== undefined).sort();
  return { inicio, fim: obra.status === "concluida" ? (l?.ultimo ?? null) : null };
}

export type Calendario = MesesDoRgo & { fechamentos: Fechamento[]; inicio: Mes | null };

/** Os meses da obra: quais já foram fechados, quais estão abertos e qual é o próximo a fechar. */
export async function lerCalendario(tx: Tx, ctx: AppContext, obra: ObraEscolhida, hoje: string): Promise<Calendario> {
  const linhas = await tx
    .select({ mes: rgoMensal.mes, em: rgoMensal.fechadoEm, por: rgoMensal.fechadoPor, comentario: rgoMensal.comentario })
    .from(rgoMensal)
    .where(daObra(ctx, obra.id))
    .orderBy(asc(rgoMensal.mes));
  const fechamentos = linhas.map((l) => ({ ...l, mes: mesDe(l.mes) }));
  const vida = await vidaDaObra(tx, obra);
  return { fechamentos, inicio: vida.inicio, ...mesesDoRgo(fechamentos.map((f) => f.mes), vida, hoje) };
}

export type RgoDoMes = {
  obra: ObraEscolhida;
  meses: { mes: Mes; fechado: boolean }[];
  mes: Mes;
  /** null = mês aberto: os números ainda mudam. */
  fechamento: Fechamento | null;
  foto: Foto;
  /** Ver `PosicaoDoMes`. Sempre zero no mês fechado e no que está em andamento. */
  depois: number;
  /** null = o mês é o primeiro da obra. */
  anterior: Comparacao | null;
  /** O próximo mês a fechar e o que ainda vale conferir. null = nenhum mês terminado está aberto. */
  aFechar: { mes: Mes; avisos: string[] } | null;
  /** Só o último fechado pode ser reaberto: os seguintes se comparam com ele. */
  podeReabrir: boolean;
};

export type RgoDaObra = {
  obras: ObraEscolhida[];
  /** null = não há obra para este usuário. */
  obra: ObraEscolhida | null;
  /** null = a obra ainda não começou. */
  rgo: RgoDoMes | null;
};

/** Tudo o que o RGO mensal mostra. A tela, a planilha e o PDF usam esta mesma leitura. */
export async function carregarRgo(ctx: AppContext, filtros: FiltrosRgo, hoje: string): Promise<RgoDaObra> {
  return withScope(ctx, async (tx) => {
    const obras = await obrasVisiveis(tx, ctx);
    const obra = escolherObra(obras, filtros.obra);
    if (!obra) return { obras, obra: null, rgo: null };
    const { fechamentos, meses, aFechar, inicio } = await lerCalendario(tx, ctx, obra, hoje);
    const fechados = fechamentos.map((f) => f.mes);
    const mes = escolherMes(meses, fechados, filtros);
    if (!mes) return { obras, obra, rgo: null };

    const mesAnterior = adicionarMeses(mes, -1);
    const guardados = new Map(
      (
        await tx
          .select({ mes: rgoMensal.mes, foto: rgoMensal.foto })
          .from(rgoMensal)
          .where(and(daObra(ctx, obra.id), inArray(rgoMensal.mes, [mes, mesAnterior].map(primeiroDiaDoMes))))
      ).map((l) => [mesDe(l.mes), guardadoSchema.parse(l.foto)]),
    );
    const avanco = await lerAvanco(tx, ctx, obra.id);
    const guardado = guardados.get(mes);
    const { foto, depois } = guardado ? { foto: guardado.foto, depois: 0 } : await lerPosicaoDoMes(tx, ctx, obra, mes, avanco, hoje);

    const fotoAnterior = guardados.get(mesAnterior)?.foto;
    let anterior: Comparacao | null = null;
    if (fotoAnterior) anterior = { mes: mesAnterior, foto: fotoAnterior, fechado: true };
    else if (guardado) anterior = guardado.anterior && { ...guardado.anterior, fechado: false };
    else if (inicio !== null && mesAnterior >= inicio) anterior = { mes: mesAnterior, foto: (await lerPosicaoDoMes(tx, ctx, obra, mesAnterior, avanco, hoje)).foto, fechado: false };

    return {
      obras,
      obra,
      rgo: {
        obra,
        meses: meses.map((m) => ({ mes: m, fechado: fechados.includes(m) })),
        mes,
        fechamento: fechamentos.find((f) => f.mes === mes) ?? null,
        foto,
        depois,
        anterior,
        aFechar:
          aFechar === null
            ? null
            : { mes: aFechar, avisos: conferirAntesDeFechar({ mes: aFechar, ultimaMedicao: situacaoFisica(avanco)?.mes ?? null, erpLidoEm: obra.erpLidoEm, sincronizando: await sincronizandoObra(tx, obra.id) }) },
        podeReabrir: mes === fechados.at(-1),
      },
    };
  });
}
