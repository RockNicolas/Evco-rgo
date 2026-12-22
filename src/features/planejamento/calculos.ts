import { porCodigo } from "@/features/resultado/calculos";
import { normalizarEdt } from "@/features/resultado/edt";

/** Item do orçamento vigente, com o percentual planejado e o medido na última leitura. */
export type ItemPlanejado = {
  unidade: string;
  /** Posição na EDT, ex.: "01.02.003". */
  codigo: string;
  descricao: string | null;
  agrupador: boolean;
  valor: number;
  planejadoBps: number | null;
  medidoBps: number | null;
};

export type EtapaNoPrazo = { codigo: string; nome: string; previsto: number; executado: number | null };

const raiz = (codigo: string) => normalizarEdt(codigo).split(".")[0]!;
const chaveDoNome = (nome: string) => nome.trim().toLocaleLowerCase("pt-BR");

/**
 * Previsto e executado de cada etapa (o primeiro nível da EDT), pesados pelo orçado de cada item.
 * A mesma etapa em unidades diferentes vira uma linha só; item sem planejamento não entra na média.
 */
export function etapasNoPrazo(itens: readonly ItemPlanejado[]): EtapaNoPrazo[] {
  const nomes = new Map(itens.filter((i) => normalizarEdt(i.codigo) === raiz(i.codigo) && i.descricao).map((i) => [`${i.unidade}|${raiz(i.codigo)}`, i.descricao!]));
  const temMedicao = itens.some((i) => i.medidoBps !== null);
  const grupos = new Map<string, { codigo: string; nome: string; valor: number; previsto: number; executado: number }>();
  for (const i of itens) {
    if (i.agrupador || i.planejadoBps === null || i.valor <= 0) continue;
    const codigo = raiz(i.codigo);
    const nome = nomes.get(`${i.unidade}|${codigo}`) ?? `Etapa ${codigo}`;
    const chave = chaveDoNome(nome);
    const g = grupos.get(chave) ?? { codigo, nome, valor: 0, previsto: 0, executado: 0 };
    g.valor += i.valor;
    g.previsto += i.valor * i.planejadoBps;
    g.executado += i.valor * (i.medidoBps ?? 0);
    grupos.set(chave, g);
  }
  return [...grupos.values()]
    .sort(porCodigo)
    .map((g) => ({ codigo: g.codigo, nome: g.nome, previsto: Math.round(g.previsto / g.valor), executado: temMedicao ? Math.round(g.executado / g.valor) : null }));
}
