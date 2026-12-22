import type { ComparativoMes } from "@/features/avanco/comparativo";
import { agruparPorFaixa } from "@/features/dashboards/faixas";
import { type Mes, diasEntre, mesDe } from "@/features/dashboards/periodo";
import { type ResultadoPrevisto, resultadoPrevisto, situacaoFisica } from "@/features/painel/calculos";
import { type LinhaEtapa, type Soma, SOMA_ZERO, comprometido, comprometidoBps, passouDoOrcado, porCodigo, somar } from "@/features/resultado/calculos";
import { CATEGORIA_GRUPOS, CATEGORIA_GRUPO_LABEL, type CategoriaGrupo, type CustoNatureza } from "@/lib/domain";
import { formatBRL } from "@/lib/money";
import { type Foto, fotoCompleta } from "./foto";
import { mesPerto } from "./meses";

// ---------- Da leitura à foto ----------

/** Em que número do mês um valor entra. "depois" = chegou com data de depois do mês e fica para o seguinte. */
export type Parte = "orcado" | "pago" | "nota" | "previsao" | "pedidos" | "depois" | "recebido" | "aportes" | "adiantamentos" | "devolucao" | "a_receber";

/** Um pedaço do custo, do orçamento ou do caixa, já na parte em que conta (ver queries.ts). O caixa não tem etapa nem natureza. */
export type Pedaco = {
  parte: Parte;
  etapaId: string | null;
  codigo: string | null;
  nome: string | null;
  natureza: CustoNatureza | null;
  grupo: CategoriaGrupo | null;
  vencimento: string | null;
  valor: number;
};

const NO_CUSTO: Partial<Record<Parte, (keyof Soma)[]>> = {
  orcado: ["orcado"],
  pago: ["pago"],
  nota: ["aPagar"],
  previsao: ["aPagar", "previsao"],
  pedidos: ["pedidos"],
};

/** Etapas, insumos e prazos saem dos mesmos pedaços: as três somas fecham entre si, centavo a centavo. */
export function montarFoto(e: { ate: string; pedacos: readonly Pedaco[]; fisico: Foto["fisico"]; comPedidos: boolean; erpLidoEm: Date | null }): { foto: Foto; depois: number } {
  const etapas = new Map<string, LinhaEtapa>();
  const insumos = new Map<CategoriaGrupo, Foto["insumos"][number]>();
  const total = (parte: Parte) => e.pedacos.reduce((s, p) => (p.parte === parte ? s + p.valor : s), 0);

  for (const p of e.pedacos) {
    const colunas = NO_CUSTO[p.parte];
    if (!colunas || p.natureza === null) continue;
    const chave = `${p.natureza}:${p.etapaId}`;
    const etapa = etapas.get(chave) ?? { ...SOMA_ZERO, etapaId: p.etapaId, codigo: p.codigo, nome: p.nome ?? "Sem etapa do orçamento", natureza: p.natureza };
    for (const c of colunas) etapa[c] += p.valor;
    etapas.set(chave, etapa);

    if (p.parte === "orcado" || p.parte === "pedidos") continue;
    // Custo lançado numa categoria de receita é erro de cadastro, mas o valor não pode sumir da soma.
    const grupo = p.grupo === null || p.grupo === "receita" ? "outros" : p.grupo;
    const insumo = insumos.get(grupo) ?? { grupo, pago: 0, aPagar: 0, previsao: 0 };
    for (const c of colunas as ("pago" | "aPagar" | "previsao")[]) insumo[c] += p.valor;
    insumos.set(grupo, insumo);
  }

  const aPagar = e.pedacos.filter((p) => p.parte === "nota" || p.parte === "previsao");
  const { faixas, semVencimento } = agruparPorFaixa(aPagar.map((p) => ({ dias: p.vencimento === null ? null : diasEntre(e.ate, p.vencimento), isPrevisao: p.parte === "previsao", valor: p.valor })));

  return {
    foto: {
      ate: e.ate,
      etapas: [...etapas.values()].filter((x) => x.orcado !== 0 || x.pago !== 0 || x.aPagar !== 0 || x.previsao !== 0 || x.pedidos !== 0).sort(porCodigo),
      insumos: CATEGORIA_GRUPOS.flatMap((g) => insumos.get(g) ?? []),
      prazos: { faixas: faixas.map((f) => ({ faixa: f.faixa, comNota: f.efetivo, previsao: f.previsao })), semVencimento },
      caixa: {
        recebido: total("recebido"),
        aportes: total("aportes"),
        adiantamentos: total("adiantamentos"),
        devolucao: total("devolucao"),
        temEntrada: (["recebido", "aportes", "adiantamentos", "a_receber"] as const).some((p) => total(p) > 0),
      },
      fisico: e.fisico,
      comPedidos: e.comPedidos,
      erpLidoEm: e.erpLidoEm?.toISOString() ?? null,
    },
    depois: total("depois"),
  };
}

/** O avanço que o RGO do mês mostra: a última medição até ele, sempre contra o previsto do mês dela. */
export function fisicoDoMes(avanco: readonly ComparativoMes[], mes: Mes): Foto["fisico"] {
  const medido = situacaoFisica(avanco.filter((m) => mesDe(m.competencia) <= mes));
  if (medido) return medido;
  const previsto = avanco.find((m) => mesDe(m.competencia) === mes)?.planejadoAcumBps ?? null;
  return previsto === null ? null : { mes, executado: null, previsto };
}

// ---------- Da foto à tela ----------

/** Entrou menos saiu, até o fim do mês. null = nenhuma receita lançada: não há saldo para mostrar. */
export const saldoEmCaixa = (f: Foto): number | null =>
  f.caixa.temEntrada ? f.caixa.recebido + f.caixa.aportes + f.caixa.adiantamentos - somar(f.etapas).pago - f.caixa.devolucao : null;

/**
 * O mês com que se compara. `fechado` false = ele não tem foto: do passado só se sabe o que tem data, então
 * comprometido, contas a pagar, pedidos e orçado ficam sem comparação.
 */
export type Comparacao = { mes: Mes; foto: Foto; fechado: boolean };

export type LinhaDoQuadro = {
  chave: string;
  rotulo: string;
  tipo: "dinheiro" | "pct";
  anterior: number | null;
  atual: number | null;
  /** Quanto mudou no mês. null = não dá para comparar. */
  noMes: number | null;
  /** O que escrever quando não há valor no mês. */
  falta?: string;
  nota?: string;
  alerta?: boolean;
  /** Linha de fechamento do quadro. */
  total?: boolean;
};

type Entrada = Omit<LinhaDoQuadro, "noMes">;
const comparar = (l: Entrada): LinhaDoQuadro => ({ ...l, noMes: l.atual === null || l.anterior === null ? null : l.atual - l.anterior });

/** Executado, previsto, orçado e comprometido: o mês, o anterior e a diferença. */
export function quadroTecnico(mes: Mes, foto: Foto, anterior: Comparacao | null): LinhaDoQuadro[] {
  const soma = somar(foto.etapas);
  const antes = anterior?.fechado ? somar(anterior.foto.etapas) : null;
  const passou = passouDoOrcado(soma);
  const semOrcado = soma.orcado <= 0;
  const { fisico } = foto;
  const deOutroMes = fisico !== null && fisico.executado !== null && fisico.mes !== mes;
  const executado = comparar({
    chave: "executado",
    rotulo: "Executado",
    tipo: "pct",
    anterior: anterior?.foto.fisico?.executado ?? null,
    atual: fisico?.executado ?? null,
    falta: "sem medição",
    nota: deOutroMes ? `medição de ${mesPerto(fisico.mes, mes)}` : undefined,
  });
  const previsto = comparar({
    chave: "previsto",
    rotulo: "Previsto",
    tipo: "pct",
    anterior: anterior?.foto.fisico?.previsto ?? null,
    atual: fisico?.previsto ?? null,
    falta: "sem previsto",
    nota: deOutroMes ? `de ${mesPerto(fisico.mes, mes)}` : undefined,
  });
  return [
    // Sem medição no mês, a diferença seria sempre zero: pareceria que a obra parou.
    ...(deOutroMes ? [{ ...executado, noMes: null }, { ...previsto, noMes: null }] : [executado, previsto]),
    comparar({ chave: "orcado", rotulo: "Orçado", tipo: "dinheiro", anterior: antes && antes.orcado > 0 ? antes.orcado : null, atual: semOrcado ? null : soma.orcado, falta: "sem orçado" }),
    comparar({ chave: "comprometido", rotulo: "Comprometido", tipo: "dinheiro", anterior: antes && comprometido(antes), atual: comprometido(soma), alerta: passou }),
    comparar({ chave: "doOrcado", rotulo: "Do orçado", tipo: "pct", anterior: antes && comprometidoBps(antes), atual: comprometidoBps(soma), falta: "sem orçado", alerta: passou }),
    comparar({
      chave: "financeiro",
      rotulo: "Pago do orçado",
      tipo: "pct",
      anterior: antes && antes.orcado > 0 ? Math.round((antes.pago / antes.orcado) * 10_000) : null,
      atual: semOrcado ? null : Math.round((soma.pago / soma.orcado) * 10_000),
      falta: "sem orçado",
    }),
  ];
}

/** Receita menos o custo no fim, com o mesmo critério do Painel da obra. Sem o retrato da versão 2, não há conta. */
export function resultadoDoRgo(foto: Foto): ResultadoPrevisto | null {
  if (!fotoCompleta(foto)) return null;
  return resultadoPrevisto(foto.receita, foto.etapas, foto.obra.status);
}

export type LinhaOrcadoComprometido = LinhaEtapa & { comprometido: number; doOrcado: number | null; passou: boolean };

/** Orçado × comprometido de cada etapa, na ordem da EDT. */
export function orcadoPorEtapa(foto: Foto): LinhaOrcadoComprometido[] {
  return foto.etapas.map((e) => ({ ...e, comprometido: comprometido(e), doOrcado: comprometidoBps(e), passou: passouDoOrcado(e) }));
}

/** Contas pagas, a pagar, pedidos e o caixa da obra: o mês, o anterior e a diferença. */
export function quadroFinanceiro(foto: Foto, anterior: Comparacao | null): LinhaDoQuadro[] {
  const soma = somar(foto.etapas);
  const antes = anterior && somar(anterior.foto.etapas);
  const guardado = anterior?.fechado ? antes : null;
  const caixa = (chave: "recebido" | "aportes" | "adiantamentos" | "devolucao", rotulo: string) =>
    comparar({ chave, rotulo, tipo: "dinheiro", anterior: anterior && anterior.foto.caixa[chave], atual: foto.caixa[chave] });
  const saldo = saldoEmCaixa(foto);
  const adiantamentos = caixa("adiantamentos", "Adiantamentos");
  return [
    comparar({ chave: "pago", rotulo: "Contas pagas", tipo: "dinheiro", anterior: antes && antes.pago, atual: soma.pago }),
    comparar({
      chave: "aPagar",
      rotulo: "Contas a pagar",
      tipo: "dinheiro",
      anterior: guardado && guardado.aPagar,
      atual: soma.aPagar,
      nota: soma.previsao === 0 ? undefined : `${formatBRL(soma.previsao)} sem nota`,
    }),
    ...(foto.comPedidos || anterior?.foto.comPedidos
      ? [comparar({ chave: "pedidos", rotulo: "Pedidos e contratos", tipo: "dinheiro", anterior: guardado && guardado.pedidos, atual: foto.comPedidos ? soma.pedidos : null, falta: "sem leitura" })]
      : []),
    caixa("recebido", "Recebido"),
    caixa("aportes", "Aportes dos sócios"),
    ...(adiantamentos.atual || adiantamentos.anterior ? [adiantamentos] : []),
    caixa("devolucao", "Devolução aos sócios"),
    comparar({ chave: "saldo", rotulo: "Saldo em caixa", tipo: "dinheiro", anterior: anterior && saldoEmCaixa(anterior.foto), atual: saldo, falta: "sem receita", alerta: saldo !== null && saldo < 0, total: true }),
  ];
}

export type BarraDeInsumo = { chave: string; nome: string; pago: number; comNota: number; previsao: number; pedidos: number; valor: number };

/** As partes de uma barra, da mais certa para a menos: a cor delas em todas as telas e o campo. */
export const PARTES_DO_INSUMO = [
  ["pago", "pago"],
  ["aPagar", "comNota"],
  ["previsao", "previsao"],
  ["pedidos", "pedidos"],
] as const;

/** O tamanho da maior barra: todas ficam na mesma escala. Valor negativo (estorno) não tem comprimento. */
export const maiorBarra = (barras: readonly BarraDeInsumo[]): number => Math.max(1, ...barras.map((b) => PARTES_DO_INSUMO.reduce((s, [, parte]) => s + Math.max(0, b[parte]), 0)));

/** O comprometido repartido por tipo de insumo, do maior para o menor. Pedidos e contratos fecham a conta, no fim. */
export function barrasDeInsumo(foto: Foto): BarraDeInsumo[] {
  const tipos = foto.insumos
    .map((i): BarraDeInsumo => ({ chave: i.grupo, nome: CATEGORIA_GRUPO_LABEL[i.grupo], pago: i.pago, comNota: i.aPagar - i.previsao, previsao: i.previsao, pedidos: 0, valor: i.pago + i.aPagar }))
    .filter((i) => i.pago !== 0 || i.comNota !== 0 || i.previsao !== 0)
    .sort((a, b) => b.valor - a.valor);
  const { pedidos } = somar(foto.etapas);
  return pedidos === 0 ? tipos : [...tipos, { chave: "pedidos", nome: "Pedidos e contratos", pago: 0, comNota: 0, previsao: 0, pedidos, valor: pedidos }];
}
