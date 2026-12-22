import type { CompraSituacao, CompromissoTipo } from "@/lib/domain";
import type { Bps } from "@/lib/percent";
import { ratear } from "@/lib/rateio";
import { assumido } from "./conta";

/** Um pedido ou contrato na tela. `falta` e `entra` são só a parte da unidade e da etapa escolhidas; o resto é dele inteiro. */
export type Compra = {
  id: string;
  tipo: CompromissoTipo;
  numero: string;
  fornecedor: string | null;
  descricao: string | null;
  /** Etapas do orçamento em que ele entra, a de maior valor primeiro. */
  etapas: string[];
  data: string | null;
  prazo: string | null;
  situacao: CompraSituacao;
  iniciado: boolean;
  atrasado: boolean;
  valor: number;
  saldo: number;
  /** false = o ERP não informou quanto falta. O saldo, então, é só o que se sabe (medido sem título) ou zero. */
  saldoConhecido: boolean;
  /** Medido que ainda não virou título: faz parte do saldo. */
  aLiberar: number;
  /** Do saldo inteiro, o que já está somado em outro lugar (ver conta.ts). */
  noContrato: number;
  previsto: number;
  duvida: number;
  adiantado: number;
  falta: number;
  entra: number;
};

/** Parte já entregue ou medida, de 0 a 100%. null = não dá para saber. */
export function feitoBps(c: Pick<Compra, "valor" | "saldo" | "aLiberar" | "saldoConhecido">): Bps | null {
  if (!c.saldoConhecido || c.valor <= 0) return null;
  return Math.min(10_000, Math.max(0, Math.round(((c.valor - c.saldo + c.aLiberar) / c.valor) * 10_000)));
}

/** Do que falta entregar ou medir ao que soma no comprometido: falta − (tudo o que está no meio) = entra. */
export type ContaDasCompras = {
  falta: number;
  naoAutorizado: number;
  noContrato: number;
  previsto: number;
  /** Parte de `previsto` descontada sem certeza de que é a mesma compra. */
  duvida: number;
  adiantado: number;
  entra: number;
};

const ZERO: ContaDasCompras = { falta: 0, naoAutorizado: 0, noContrato: 0, previsto: 0, duvida: 0, adiantado: 0, entra: 0 };

/** Com filtro de unidade ou etapa, cada motivo entra na proporção da parte escolhida. */
export function contaDaCompra(c: Compra): ContaDasCompras {
  const fora = c.falta - c.entra;
  if (!assumido(c)) return { ...ZERO, falta: c.falta, naoAutorizado: fora, entra: c.entra };
  const [noContrato, previsto, adiantado] = ratear(fora, [c.noContrato, c.previsto, c.adiantado]) as [number, number, number];
  return { falta: c.falta, naoAutorizado: 0, noContrato, previsto, duvida: c.previsto > 0 ? Math.round((previsto * c.duvida) / c.previsto) : 0, adiantado, entra: c.entra };
}

export type ResumoDaLista = { quantidade: number; valor: number; falta: number; aLiberar: number; atrasados: number };
export type ResumoDasCompras = Record<CompromissoTipo, ResumoDaLista> & {
  conta: ContaDasCompras;
  /** Fornecedores com previsão descontada sem certeza, em ordem alfabética. */
  emDuvida: string[];
  /** Quantas compras estão sem saldo conhecido: o que falta nelas não soma em lugar nenhum. */
  semSaldo: number;
};

export function resumirCompras(compras: readonly Compra[]): ResumoDasCompras {
  const lista = (tipo: CompromissoTipo): ResumoDaLista => {
    const delas = compras.filter((c) => c.tipo === tipo);
    const soma = (campo: "valor" | "falta" | "aLiberar", quais = delas) => quais.reduce((s, c) => s + c[campo], 0);
    // Sem saldo conhecido, o valor pode ser o do contrato em todas as obras dele.
    return { quantidade: delas.length, valor: soma("valor", delas.filter((c) => c.saldoConhecido)), falta: soma("falta"), aLiberar: soma("aLiberar"), atrasados: delas.filter((c) => c.atrasado).length };
  };
  const conta = compras.map(contaDaCompra).reduce((a, b) => {
    const total = { ...a };
    for (const campo of Object.keys(ZERO) as (keyof ContaDasCompras)[]) total[campo] += b[campo];
    return total;
  }, ZERO);
  const emDuvida = [...new Set(compras.filter((c) => contaDaCompra(c).duvida > 0).map((c) => c.fornecedor ?? "fornecedor não informado"))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  return { pedido: lista("pedido"), contrato: lista("contrato"), conta, emDuvida, semSaldo: compras.filter((c) => !c.saldoConhecido).length };
}
