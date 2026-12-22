import type { ComparativoMes } from "@/features/avanco/comparativo";
import { type Mes, adicionarMeses, diasEntre, mesDe, mesesEntre, somarDias } from "@/features/dashboards/periodo";
import { type LinhaEtapa, type Soma, comprometido, custoNoFim, porCodigo, somar } from "@/features/resultado/calculos";
import type { ObraStatus } from "@/lib/domain";

// ---------- Qual é o resultado? ----------

export type Receita = { contratada: number | null; recebida: number; aReceber: number };

export type ResultadoPrevisto = {
  /** null = nenhuma receita informada nem lançada: sem ela não há resultado para prever. */
  receita: number | null;
  /** null = obra em andamento sem orçamento: o que ela já gastou não diz quanto vai custar. */
  custo: number | null;
  /** Só existe com os dois lados da conta. */
  resultado: number | null;
  /** Resultado sobre a receita. */
  bps: number | null;
};

function fechar(receita: number | null, custo: number | null): ResultadoPrevisto {
  if (receita === null || custo === null) return { receita, custo, resultado: null, bps: null };
  return { receita, custo, resultado: receita - custo, bps: receita > 0 ? Math.round(((receita - custo) / receita) * 10_000) : null };
}

/** Terminada, a obra custou o que gastou, o que ainda deve e o que ainda está comprado: o orçado que sobrou não será mais gasto. */
function custoPrevisto(etapas: readonly LinhaEtapa[], status: ObraStatus): number | null {
  const soma = somar(etapas);
  if (status === "concluida" && comprometido(soma) > 0) return comprometido(soma);
  return soma.orcado > 0 ? custoNoFim(etapas) : null;
}

/** Receita da obra menos o custo previsto no fim. Sem receita contratada, vale o recebido mais o que falta receber. */
export function resultadoPrevisto(r: Receita, etapas: readonly LinhaEtapa[], status: ObraStatus): ResultadoPrevisto {
  const lancada = r.recebida + r.aReceber;
  return fechar(r.contratada ?? (lancada === 0 ? null : lancada), custoPrevisto(etapas, status));
}

/** Várias obras juntas, só as que têm a conta completa: somar um lado sem o outro inventaria prejuízo ou lucro. */
export function somarResultados(partes: readonly ResultadoPrevisto[]): ResultadoPrevisto {
  const completas = partes.filter((p) => p.resultado !== null);
  if (completas.length === 0) return fechar(null, null);
  return fechar(completas.reduce((t, p) => t + p.receita!, 0), completas.reduce((t, p) => t + p.custo!, 0));
}

// ---------- O dinheiro dá? ----------

/** Prazos do caixa previsto, em dias a partir de hoje. */
export const PRAZOS_DO_CAIXA = [30, 45, 60, 90, 120] as const;
const HORIZONTE = PRAZOS_DO_CAIXA[PRAZOS_DO_CAIXA.length - 1]!;

/** Soma do que vence em um dia. `vencimento` null = lançamento em aberto sem data. */
export type MovimentoPrevisto = { vencimento: string | null; entra: number; sai: number };

export type CaixaPrevisto = {
  /** Recebido menos pago até hoje. Não é o saldo do banco, que ainda não é lido. */
  saldoHoje: number;
  /** Saldo hoje (dias = 0) e no fim de cada prazo. */
  pontos: { dias: number; data: string; saldo: number }[];
  entra: number;
  sai: number;
  /** Em aberto sem vencimento: fica fora da previsão. */
  semVencimento: { entra: number; sai: number };
  /** Primeiro dia em que o saldo fica negativo e o pior saldo até o fim do prazo. */
  negativo: { desde: string; pior: number; em: string } | null;
};

/** O que já venceu e continua em aberto conta para hoje: ainda vai entrar ou sair. */
export function preverCaixa(saldoHoje: number, movimentos: readonly MovimentoPrevisto[], hoje: string): CaixaPrevisto {
  const porDia = new Map<number, number>();
  const semVencimento = { entra: 0, sai: 0 };
  let entra = 0;
  let sai = 0;
  for (const m of movimentos) {
    if (m.vencimento === null) {
      semVencimento.entra += m.entra;
      semVencimento.sai += m.sai;
      continue;
    }
    const dia = Math.max(0, diasEntre(hoje, m.vencimento));
    if (dia > HORIZONTE) continue;
    entra += m.entra;
    sai += m.sai;
    porDia.set(dia, (porDia.get(dia) ?? 0) + m.entra - m.sai);
  }

  const pontos = [{ dias: 0, data: hoje, saldo: saldoHoje }];
  let saldo = saldoHoje;
  let negativo: CaixaPrevisto["negativo"] = saldoHoje < 0 ? { desde: hoje, pior: saldoHoje, em: hoje } : null;
  for (let dia = 0; dia <= HORIZONTE; dia++) {
    saldo += porDia.get(dia) ?? 0;
    if (saldo < 0 && (negativo === null || saldo < negativo.pior)) {
      const data = somarDias(hoje, dia);
      negativo = { desde: negativo?.desde ?? data, pior: saldo, em: data };
    }
    if ((PRAZOS_DO_CAIXA as readonly number[]).includes(dia)) pontos.push({ dias: dia, data: somarDias(hoje, dia), saldo });
  }
  return { saldoHoje, pontos, entra, sai, semVencimento, negativo };
}

// ---------- Em que ponto a obra está? ----------

/** Percentuais acumulados do mês, em pontos-base. null = sem informação naquele mês. */
export type PontoDaCurva = { mes: Mes; previsto: number | null; executado: number | null; pago: number | null };

const MAX_MESES = 120;

/**
 * Previsto e executado (avanço físico) e pago (custo pago ÷ orçado), do primeiro ao último mês da obra.
 * O pago para no mês atual: depois dele não há o que mostrar.
 */
export function montarCurva(e: {
  avanco: readonly ComparativoMes[];
  pagoPorMes: readonly { mes: Mes; valor: number }[];
  orcado: number;
  inicio: string | null;
  fim: string | null;
  hoje: string;
}): PontoDaCurva[] {
  const fisico = new Map(e.avanco.map((m) => [mesDe(m.competencia), m]));
  const atual = mesDe(e.hoje);
  const comPago = e.orcado > 0 ? e.pagoPorMes : [];
  const extremos = [...fisico.keys(), ...comPago.map((p) => p.mes), ...(e.inicio ? [mesDe(e.inicio)] : []), ...(e.fim ? [mesDe(e.fim)] : [])].sort();
  if (fisico.size === 0 && comPago.length === 0) return [];
  const de = extremos[0]!;
  const ate = extremos[extremos.length - 1]! < atual && comPago.length > 0 ? atual : extremos[extremos.length - 1]!;
  const limite = adicionarMeses(de, MAX_MESES - 1);

  const valores = new Map<Mes, number>();
  for (const p of comPago) valores.set(p.mes, (valores.get(p.mes) ?? 0) + p.valor);
  let pago = 0;
  return mesesEntre(de, ate < limite ? ate : limite).map((mes) => {
    pago += valores.get(mes) ?? 0;
    const m = fisico.get(mes);
    return {
      mes,
      previsto: m?.planejadoAcumBps ?? null,
      executado: m?.realizadoAcumBps ?? null,
      pago: comPago.length > 0 && mes <= atual ? Math.round((pago / e.orcado) * 10_000) : null,
    };
  });
}

export type SituacaoFisica = { mes: Mes; executado: number; previsto: number | null };

/** Menos de um ponto percentual é arredondamento de medição, não atraso. */
const ATRASO_MINIMO_BPS = 100;
export const estaAtrasada = (f: SituacaoFisica | null): f is SituacaoFisica & { previsto: number } => f !== null && f.previsto !== null && f.previsto - f.executado >= ATRASO_MINIMO_BPS;

/** Último mês com avanço executado, e o previsto dele: comparar meses diferentes inventaria atraso. */
export function situacaoFisica(avanco: readonly ComparativoMes[]): SituacaoFisica | null {
  for (let i = avanco.length - 1; i >= 0; i--) {
    const m = avanco[i]!;
    if (m.realizadoAcumBps !== null) return { mes: mesDe(m.competencia), executado: m.realizadoAcumBps, previsto: m.planejadoAcumBps };
  }
  return null;
}

// ---------- Quanto já foi assumido? ----------

export type Andar = { chave: string; nome: string; soma: Soma };

const MAX_ANDARES = 12;
const FUNDACAO = /funda[cç]|infra-?estrutura/i;

/**
 * As etapas do custo direto como andares de um prédio, de baixo (primeira da EDT) para cima. O que vem até
 * a fundação fica abaixo do chão. Passando do limite, as menores viram um andar só, no alto.
 */
export function andaresDaObra(etapas: readonly LinhaEtapa[]): { andares: Andar[]; subsolo: number } {
  const diretas = etapas.filter((e) => e.natureza === "direto" && e.etapaId !== null).sort(porCodigo);
  const tamanho = (e: LinhaEtapa) => Math.max(e.orcado, comprometido(e));
  const maiores = new Set([...diretas].sort((a, b) => tamanho(b) - tamanho(a)).slice(0, diretas.length > MAX_ANDARES ? MAX_ANDARES - 1 : MAX_ANDARES));
  const visiveis = diretas.filter((e) => maiores.has(e));
  const resto = diretas.filter((e) => !maiores.has(e));
  const andares: Andar[] = visiveis.map((e) => ({ chave: e.etapaId!, nome: e.nome, soma: e }));
  if (resto.length > 0) andares.push({ chave: "demais", nome: `Outras ${resto.length} etapas`, soma: somar(resto) });

  // A primeira fundação e as seguintes a ela ("Fundação rasa", "Fundação profunda"); outra bem acima não conta.
  let subsolo = visiveis.findIndex((e) => FUNDACAO.test(e.nome)) + 1;
  while (subsolo > 0 && subsolo < visiveis.length && FUNDACAO.test(visiveis[subsolo]!.nome)) subsolo++;
  return { andares, subsolo };
}
