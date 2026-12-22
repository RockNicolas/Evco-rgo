import type { CompraSituacao, CompromissoTipo } from "@/lib/domain";
import { ratear } from "@/lib/rateio";

/**
 * Do saldo de pedidos e contratos ao comprometido, sem contar a mesma compra duas vezes (puro).
 *
 * Um pedido ou contrato pode já ter deixado rastro no contas a pagar: um título de previsão (que o EVCO soma como
 * "Previsão, sem nota") ou um adiantamento (que soma como "Pago" ou, antes disso, como conta a pagar). Então só entra
 * no comprometido
 *
 *   o que falta entregar ou medir − o que já está previsto − o que foi adiantado
 *
 * O Sienge diz qual é a previsão de cada PEDIDO; a do CONTRATO, não: vale a do módulo de medições para o mesmo
 * fornecedor. Previsão do mesmo fornecedor lançada por outro caminho pode ser ou não a mesma compra: o desconto é
 * feito, mas fica marcado como dúvida para a tela avisar.
 */

/** O que fazer com a previsão do mesmo fornecedor que o ERP não liga a nenhuma compra. */
export type ModoPrevisao = "descobrir" | "somar" | "descontar";

export type CompromissoNaConta = {
  id: string;
  tipo: CompromissoTipo;
  integracaoId: string;
  numero: string;
  fornecedorOrigem: string | null;
  fornecedor: string | null;
  situacao: CompraSituacao;
  /** Já houve entrega ou medição. */
  iniciado: boolean;
  saldo: number;
  tituloPrevisao: string | null;
  /** Pedido: o contrato de onde o valor dele é descontado. Contrato: ele mesmo. Formato "CT/123A". */
  contrato: string | null;
};

/** Título de custo em aberto, sem nota, na mesma obra. */
export type PrevisaoAberta = {
  integracaoId: string | null;
  titulo: string | null;
  documento: string | null;
  /** Módulo do ERP que gerou o título. Nulo = não se sabe (planilha, cadastro à mão, leitura antiga). */
  modulo: string | null;
  credorOrigem: string | null;
  contraparte: string | null;
  valor: number;
};

/** Adiantamento pago ou já no contas a pagar (positivo) ou abatido (negativo) na mesma obra. */
export type Adiantamento = { integracaoId: string | null; credorOrigem: string | null; contraparte: string | null; valor: number };

export type ContaDoCompromisso = {
  /** Saldo que já está no contas a pagar como previsão. */
  previsto: number;
  /** Parte de `previsto` descontada sem certeza. */
  duvida: number;
  adiantado: number;
  /** Saldo do pedido que já está no saldo do contrato de faturamento direto. */
  noContrato: number;
  /** O que entra no comprometido. */
  conta: number;
};

/** Módulos do Sienge que geram previsão de compra: pedidos (AC) e contratos (ME). */
const MODULO_PEDIDO = "AC";
const MODULO_CONTRATO = "ME";

/**
 * Só é compromisso o que foi autorizado. A compra que já começou a chegar ou a ser medida também conta: um aditivo à
 * espera de autorização não desfaz o que já estava contratado.
 */
export const assumido = (c: Pick<CompromissoNaConta, "situacao" | "iniciado">): boolean => c.situacao === "autorizado" || c.iniciado;

const simples = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Nome sem acento, pontuação e tipo de empresa: "Concreto Forte Ltda." = "CONCRETO FORTE". */
export const nomeComparavel = (nome: string | null): string =>
  simples(nome ?? "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(ltda|eireli|epp|me|sa|s a)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();

const documentoComparavel = (d: string | null) => simples(d ?? "").replace(/[^a-z0-9]+/g, "");

type Fornecedor = { integracaoId: string | null; codigo: string | null; /** Já em `nomeComparavel`. */ nome: string };

/** O mesmo fornecedor: pelo código do ERP e, quando um dos lados não tem código, pelo nome. */
function mesmoFornecedor(a: Fornecedor, b: Fornecedor): boolean {
  if (a.codigo && b.codigo && a.integracaoId === b.integracaoId) return a.codigo === b.codigo;
  return a.nome !== "" && a.nome === b.nome;
}

const credorDe = (x: { integracaoId: string | null; credorOrigem: string | null; contraparte: string | null }): Fornecedor => ({ integracaoId: x.integracaoId, codigo: x.credorOrigem, nome: nomeComparavel(x.contraparte) });

/** Junta os lançamentos do mesmo fornecedor: a divisão entre as compras dele é uma só. */
function porFornecedor<T extends { integracaoId: string | null; credorOrigem: string | null; contraparte: string | null; valor: number }>(itens: readonly T[]): { fornecedor: Fornecedor; valor: number }[] {
  const grupos: { fornecedor: Fornecedor; valor: number }[] = [];
  for (const i of itens) {
    const fornecedor = credorDe(i);
    const grupo = grupos.find((g) => mesmoFornecedor(g.fornecedor, fornecedor));
    if (grupo) grupo.valor += i.valor;
    else grupos.push({ fornecedor, valor: i.valor });
  }
  return grupos;
}

/** Compromissos, previsões e adiantamentos de UMA obra. Devolve a conta de cada compromisso. */
export function contarCompromissos(
  compromissos: readonly CompromissoNaConta[],
  previsoes: readonly PrevisaoAberta[],
  adiantamentos: readonly Adiantamento[],
  modo: ModoPrevisao,
): Map<string, ContaDoCompromisso> {
  const contas = new Map<string, ContaDoCompromisso>();
  /** O que ainda não foi explicado do saldo. Compra não autorizada não soma nada. */
  const resta = new Map<string, number>();
  const fornecedores = new Map<string, Fornecedor>();
  const doFornecedor = (alvos: readonly CompromissoNaConta[], f: Fornecedor) => alvos.filter((c) => mesmoFornecedor(fornecedores.get(c.id)!, f));
  for (const c of compromissos) {
    fornecedores.set(c.id, { integracaoId: c.integracaoId, codigo: c.fornecedorOrigem, nome: nomeComparavel(c.fornecedor) });
    contas.set(c.id, { previsto: 0, duvida: 0, adiantado: 0, noContrato: 0, conta: 0 });
    resta.set(c.id, assumido(c) ? Math.max(0, c.saldo) : 0);
  }
  const descontar = (id: string, valor: number, destino: "previsto" | "adiantado" | "noContrato", emDuvida = false) => {
    const v = Math.min(resta.get(id)!, Math.max(0, valor));
    const conta = contas.get(id)!;
    conta[destino] += v;
    if (emDuvida) conta.duvida += v;
    resta.set(id, resta.get(id)! - v);
  };
  /** Divide `valor` entre as compras, na proporção do que falta em cada uma, até zerar o que falta. */
  const dividir = (alvos: readonly CompromissoNaConta[], valor: number, destino: "previsto" | "adiantado", emDuvida = false) => {
    const pesos = alvos.map((c) => resta.get(c.id)!);
    const total = Math.min(valor, pesos.reduce((s, p) => s + p, 0));
    if (total <= 0) return;
    ratear(total, pesos).forEach((v, i) => descontar(alvos[i]!.id, v, destino, emDuvida));
  };

  const livres = new Set(previsoes);
  const usar = (serve: (p: PrevisaoAberta) => boolean): number => {
    let total = 0;
    for (const p of [...livres]) {
      if (!serve(p)) continue;
      livres.delete(p);
      total += p.valor;
    }
    return total;
  };

  const contratoDe = new Map(compromissos.filter((c) => c.tipo === "contrato" && c.contrato && resta.get(c.id)! > 0).map((c) => [`${c.integracaoId}|${c.contrato}`, c]));

  // 1) Pedido: o ERP diz qual é o título de previsão dele. No faturamento direto, o valor já está no saldo do
  //    contrato, então é do contrato que a previsão sai.
  for (const c of compromissos) {
    if (c.tipo !== "pedido") continue;
    const previsto = c.tituloPrevisao ? usar((p) => p.integracaoId === c.integracaoId && p.titulo === c.tituloPrevisao) : 0;
    const contrato = c.contrato ? contratoDe.get(`${c.integracaoId}|${c.contrato}`) : undefined;
    if (contrato) descontar(c.id, c.saldo, "noContrato");
    descontar(contrato?.id ?? c.id, previsto, "previsto");
  }
  // Previsão de pedido que não está na lista: é de uma compra já entregue ou de outra obra, não destas.
  usar((p) => p.modulo === MODULO_PEDIDO);

  // 2) Contrato: a previsão com o número dele e, sem isso, as do fornecedor, divididas entre os contratos.
  const contratos = compromissos.filter((c) => c.tipo === "contrato");
  for (const c of contratos) {
    const numero = documentoComparavel(c.numero);
    descontar(c.id, usar((p) => p.modulo === MODULO_CONTRATO && p.integracaoId === c.integracaoId && documentoComparavel(p.documento) === numero && mesmoFornecedor(fornecedores.get(c.id)!, credorDe(p))), "previsto");
  }
  const deContrato = [...livres].filter((p) => p.modulo === MODULO_CONTRATO);
  usar((p) => p.modulo === MODULO_CONTRATO);
  for (const g of porFornecedor(deContrato)) dividir(doFornecedor(contratos, g.fornecedor), g.valor, "previsto");

  // 3) Previsão do mesmo fornecedor lançada por outro caminho: não dá para saber se é a mesma compra. O pedido com
  //    título próprio já está resolvido.
  if (modo !== "somar") {
    const abertos = compromissos.filter((c) => !c.tituloPrevisao || c.tipo === "contrato");
    for (const g of porFornecedor([...livres])) dividir(doFornecedor(abertos, g.fornecedor), g.valor, "previsto", modo === "descobrir");
  }

  // 4) Adiantamento ainda não abatido: já está no pago ou no a pagar.
  for (const g of porFornecedor(adiantamentos)) dividir(doFornecedor(compromissos, g.fornecedor), g.valor, "adiantado");

  for (const c of compromissos) contas.get(c.id)!.conta = resta.get(c.id)!;
  return contas;
}
