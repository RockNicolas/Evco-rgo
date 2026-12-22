import type { LancamentoTipo } from "@/lib/domain";

/**
 * O que uma baixa do Sienge significa para o EVCO. No Sienge, "baixa" é qualquer coisa que quita a
 * parcela, e nem toda baixa é dinheiro: cancelamento, substituição e reparcelamento também quitam.
 */
export type DestinoBaixa =
  /** Dinheiro que saiu ou entrou. */
  | "pago"
  /** Receita quitada com um adiantamento já recebido: conta no resultado, mas não entra dinheiro agora. */
  | "sem_caixa"
  /** Não é pagamento: não entra em nenhum total. */
  | "fora";

const normalizar = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

const PAGAMENTO = /^(pagamento|pagto|pgto|recebimento|recebto|adiantamento)\b/;
const ABATE_ADIANTAMENTO = /^(abatimento|compensacao|apropriacao|baixa)\b.*\badiantamento/;
const NAO_E_PAGAMENTO = /^(cancelamento|substituicao|reparcelamento|renegociacao|distrato|abatimento|compensacao|transferencia|cessao|estorno|perda)\b/;

/**
 * Decide pelo NOME do tipo da baixa: a API devolve o código, mas a documentação não publica a lista de
 * códigos. Na dúvida NÃO conta como pago (contar um cancelamento como pagamento seria um erro
 * silencioso); o tipo aparece no diário da sincronização e o administrador pode incluí-lo em
 * `tiposBaixaPagos`.
 */
export function destinoDaBaixa(nome: string | null | undefined, tipo: LancamentoTipo, tiposPagos: readonly string[] = []): { destino: DestinoBaixa; conhecida: boolean } {
  const n = normalizar(nome ?? "");
  // Sem o nome não dá para distinguir: segue como pagamento (é o caso normal) e quem chama avisa.
  if (n === "") return { destino: "pago", conhecida: true };
  if (tiposPagos.some((t) => normalizar(t) === n)) return { destino: "pago", conhecida: true };
  if (PAGAMENTO.test(n)) return { destino: "pago", conhecida: true };
  // Custo: o adiantamento ao fornecedor já contou quando foi pago; contar o abatimento dobraria o valor.
  if (tipo === "receita" && ABATE_ADIANTAMENTO.test(n)) return { destino: "sem_caixa", conhecida: true };
  return { destino: "fora", conhecida: NAO_E_PAGAMENTO.test(n) || ABATE_ADIANTAMENTO.test(n) };
}
