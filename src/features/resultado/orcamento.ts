import type { AppContext } from "@/features/auth/context";
import { withScope } from "@/server/db/scope";
import { type LinhaEtapa, type Soma, acimaDoOrcado, comprometido, porCodigo, somar } from "./calculos";
import { SEM_ETAPA } from "./constantes";
import { type EtapaAberta, type FiltrosOrcamento, chaveEtapa } from "./filtros";
import {
  type DocumentoDaLinha,
  type LinhaItem,
  type LinhaUnidade,
  type ObraEscolhida,
  type Unidade,
  documentosDaLinha,
  escolherObra,
  linhasDoOrcamento,
  obrasVisiveis,
  somasPorEtapa,
  somasPorUnidade,
  unidadesDaObra,
} from "./queries";

export const ITENS_POR_PAGINA = 100;

export type DadosDoOrcamento = {
  obra: ObraEscolhida;
  /** Filtros que valeram de fato: unidade ou etapa de outra obra é ignorada. */
  filtros: FiltrosOrcamento;
  unidades: Unidade[];
  etapas: LinhaEtapa[];
  total: Soma;
  porUnidade: LinhaUnidade[] | null;
  aberta: (EtapaAberta & { itens: LinhaItem[]; totalItens: number; pagina: number; totalPaginas: number }) | null;
  composicao: { linha: string; documentos: DocumentoDaLinha[]; total: number } | null;
};

export type TelaOrcamento = { obras: ObraEscolhida[]; dados: DadosDoOrcamento | null };

/** Itens na ordem da EDT e, no mesmo item, por unidade. */
const ordemDosItens = (a: LinhaItem, b: LinhaItem) => porCodigo(a, b) || (a.unidadeNome ?? "").localeCompare(b.unidadeNome ?? "", "pt-BR", { numeric: true });

/** Etapa que abre sozinha: a que mais passou do orçado ou, sem nenhuma, a maior. */
export function etapaInicial(etapas: readonly LinhaEtapa[]): LinhaEtapa | undefined {
  const pior = acimaDoOrcado(etapas)[0];
  if (pior) return etapas.find((e) => e.etapaId === pior.etapaId && e.natureza === pior.natureza);
  return [...etapas].sort((a, b) => b.orcado - a.orcado || comprometido(b) - comprometido(a))[0];
}

export async function carregarOrcamento(ctx: AppContext, pedido: FiltrosOrcamento): Promise<TelaOrcamento> {
  return withScope(ctx, async (tx) => {
    const obras = await obrasVisiveis(tx, ctx);
    const obra = escolherObra(obras, pedido.obra);
    if (!obra) return { obras, dados: null };

    const unidades = await unidadesDaObra(tx, ctx, obra.id);
    const filtros = { ...pedido, unidade: unidades.some((u) => u.codigo === pedido.unidade) ? pedido.unidade : undefined };
    const recorte = { obraId: obra.id, unidade: filtros.unidade };
    const etapas = await somasPorEtapa(tx, ctx, recorte, filtros.custo);
    const dados: DadosDoOrcamento = { obra, filtros, unidades, etapas, total: somar(etapas), porUnidade: null, aberta: null, composicao: null };

    if (filtros.ver === "unidade" && unidades.length > 0) {
      dados.porUnidade = (await somasPorUnidade(tx, ctx, recorte, filtros.custo)).sort((a, b) => Number(a.codigo === "") - Number(b.codigo === "") || a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }));
      return { obras, dados };
    }

    const pedida = filtros.aberta;
    const escolhida = pedida === undefined ? undefined : etapas.find((e) => pedida !== "nenhuma" && chaveEtapa(e) === `${pedida.natureza}:${pedida.etapa}`);
    const alvo = pedida === "nenhuma" ? undefined : (escolhida ?? etapaInicial(etapas));
    if (!alvo) return { obras, dados };

    const etapa = alvo.etapaId ?? SEM_ETAPA;
    const itens = (await linhasDoOrcamento(tx, ctx, { ...recorte, etapa }, alvo.natureza)).sort(ordemDosItens);
    const totalPaginas = Math.max(1, Math.ceil(itens.length / ITENS_POR_PAGINA));
    const pagina = Math.min(filtros.pagina, totalPaginas);
    dados.aberta = { natureza: alvo.natureza, etapa, itens: itens.slice((pagina - 1) * ITENS_POR_PAGINA, pagina * ITENS_POR_PAGINA), totalItens: itens.length, pagina, totalPaginas };

    const linha = itens.find((i) => i.linha === filtros.item)?.linha;
    if (linha) dados.composicao = { linha, ...(await documentosDaLinha(tx, ctx, recorte, { linha, etapa, natureza: alvo.natureza })) };
    return { obras, dados };
  });
}

/** Todas as etapas com todos os itens, para a planilha. `null` = obra que o usuário não enxerga. */
export async function orcamentoParaExportar(ctx: AppContext, pedido: FiltrosOrcamento) {
  return withScope(ctx, async (tx) => {
    const obra = escolherObra(await obrasVisiveis(tx, ctx), pedido.obra);
    if (!obra) return null;
    const unidades = await unidadesDaObra(tx, ctx, obra.id);
    const unidade = unidades.find((u) => u.codigo === pedido.unidade);
    const recorte = { obraId: obra.id, unidade: unidade?.codigo };
    const etapas = (await somasPorEtapa(tx, ctx, recorte, pedido.custo)).sort(porCodigo);
    const itens = (await linhasDoOrcamento(tx, ctx, recorte, pedido.custo)).sort(ordemDosItens);
    return { obra, unidade, etapas, itens, total: somar(etapas) };
  });
}

export type OrcamentoExportado = NonNullable<Awaited<ReturnType<typeof orcamentoParaExportar>>>;
