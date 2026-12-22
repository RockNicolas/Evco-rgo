import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { AppContext } from "@/features/auth/context";
import { visivelPorObra } from "@/features/auth/scope-filters";
import { compararAvanco } from "@/features/avanco/comparativo";
import type { Mes } from "@/features/dashboards/periodo";
import { type PontoDaCurva, type SituacaoFisica, montarCurva, situacaoFisica } from "@/features/painel/calculos";
import { comBase } from "@/features/resultado/base";
import { somar } from "@/features/resultado/calculos";
import { type ObraEscolhida, type Unidade, escolherObra, obrasVisiveis, somasPorEtapa } from "@/features/resultado/queries";
import { avancoFisico, orcamentoItem } from "@/server/db/schema";
import { withScope } from "@/server/db/scope";
import { type EtapaNoPrazo, etapasNoPrazo } from "./calculos";

/** Filtros da URL; valor inválido é descartado. */
export const filtrosPlanejamentoSchema = z.object({
  obra: z.uuid().optional().catch(undefined),
  unidade: z.string().max(40).optional().catch(undefined),
  versao: z.coerce.number().int().min(0).max(999).optional().catch(undefined),
});
export type FiltrosPlanejamento = z.infer<typeof filtrosPlanejamentoSchema>;

export type DadosDoPlanejamento = {
  obra: ObraEscolhida;
  fisico: SituacaoFisica | null;
  curva: PontoDaCurva[];
  etapas: EtapaNoPrazo[];
  /** Versões do planejamento que existem, da mais antiga para a mais nova, e a que está na tela. */
  versoes: number[];
  versao: number | null;
  unidades: Unidade[];
  unidade: string | undefined;
};

export type TelaPlanejamento = { obras: ObraEscolhida[]; dados: DadosDoPlanejamento | null };

export async function carregarPlanejamento(ctx: AppContext, pedido: FiltrosPlanejamento, hoje: string): Promise<TelaPlanejamento> {
  return withScope(ctx, async (tx) => {
    const obras = await obrasVisiveis(tx, ctx);
    const obra = escolherObra(obras, pedido.obra);
    if (!obra) return { obras, dados: null };

    const linhas = await tx
      .select({ competencia: avancoFisico.competencia, tipo: avancoFisico.tipo, versao: avancoFisico.versao, pctMesBps: avancoFisico.pctMesBps, pctAcumBps: avancoFisico.pctAcumBps })
      .from(avancoFisico)
      .where(and(eq(avancoFisico.obraId, obra.id), visivelPorObra(ctx, { empresaId: avancoFisico.empresaId, obraId: avancoFisico.obraId })));
    const versoes = [...new Set(linhas.filter((l) => l.tipo === "planejado").map((l) => l.versao))].sort((a, b) => a - b);
    const versao = pedido.versao !== undefined && versoes.includes(pedido.versao) ? pedido.versao : (versoes[0] ?? null);
    const avanco = compararAvanco(linhas, versao ?? undefined);

    const somas = await somasPorEtapa(tx, ctx, { obraId: obra.id });
    const pagoPorMes = (
      await tx.execute(sql`${comBase(ctx, { obraId: obra.id })} select to_char(pago_em, 'YYYY-MM') as mes, sum(valor)::bigint as valor
        from fatia where situacao = 'realizado' and classe = 'operacional' group by 1`)
    ).rows as { mes: Mes; valor: string }[];
    const curva = montarCurva({ avanco, pagoPorMes: pagoPorMes.map((p) => ({ mes: p.mes, valor: Number(p.valor) })), orcado: somar(somas).orcado, inicio: obra.dataInicio, fim: obra.dataFimPrevista, hoje });

    const itens = await tx
      .select({
        unidade: orcamentoItem.unidadeCodigo,
        unidadeNome: orcamentoItem.unidadeNome,
        codigo: orcamentoItem.codigo,
        descricao: orcamentoItem.descricao,
        agrupador: orcamentoItem.agrupador,
        valor: orcamentoItem.valorOrcadoCentavos,
        planejadoBps: orcamentoItem.planejadoBps,
        medidoBps: orcamentoItem.medidoBps,
      })
      .from(orcamentoItem)
      .where(and(eq(orcamentoItem.obraId, obra.id), eq(orcamentoItem.vigente, true), visivelPorObra(ctx, { empresaId: orcamentoItem.empresaId, obraId: orcamentoItem.obraId })));
    const unidades = [...new Map(itens.filter((i) => i.unidade !== "").map((i) => [i.unidade, i.unidadeNome ?? i.unidade]))]
      .map(([codigo, nome]) => ({ codigo, nome }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    const unidade = unidades.some((u) => u.codigo === pedido.unidade) ? pedido.unidade : undefined;
    const etapas = etapasNoPrazo(unidade === undefined ? itens : itens.filter((i) => i.unidade === unidade));

    return { obras, dados: { obra, fisico: situacaoFisica(avanco), curva, etapas, versoes, versao, unidades, unidade } };
  });
}
