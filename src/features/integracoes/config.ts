import { z } from "zod";

/**
 * Configuração de uma integração (coluna `integracao.config`, jsonb). Valores ausentes assumem os
 * padrões abaixo, então integrações antigas continuam válidas quando campos novos surgem.
 */
export const configIntegracaoSchema = z.object({
  /** Sienge: indexador de correção cadastrado no Sienge (parâmetro obrigatório do contas a pagar). */
  indexadorCorrecaoId: z.number().int().positive().optional(),
  /** Carga histórica: quantos meses para trás, por competência. */
  mesesHistorico: z.number().int().min(1).max(120).default(24),
  /** Sincronização normal: meses para trás que ainda são reprocessados (pagamentos, novas parcelas). */
  mesesReprocessar: z.number().int().min(1).max(24).default(3),
  /** Meses à frente (contas a pagar/receber projetadas). */
  mesesFuturos: z.number().int().min(0).max(24).default(6),
  /** Meses em cada consulta: quanto mais, menos consultas gastas da cota diária do ERP. */
  mesesPorConsulta: z.number().int().min(1).max(12).default(6),
  /** Teto de consultas em massa (BULK) por dia, conforme o pacote contratado no Sienge. Nulo = sem teto. */
  limiteBulkDia: z.number().int().min(1).max(100_000).nullable().default(null),
  /** Teto de consultas REST por dia (pedidos, contratos e medições usam essa API). Nulo = sem teto. */
  limiteRestDia: z.number().int().min(1).max(1_000_000).nullable().default(null),
  /** Valor da baixa considerado realizado: líquido (desembolsado) ou bruto. */
  valorPagamento: z.enum(["liquido", "bruto"]).default("liquido"),
  /** Tipos de baixa do ERP que também são pagamento, além dos que o EVCO já reconhece. */
  tiposBaixaPagos: z.array(z.string().trim().min(1).max(80)).max(40).default([]),
  /** Escala dos percentuais de execução que o ERP devolve. */
  escalaPercentual: z.enum(["0-100", "0-1"]).default("0-100"),
  sincronizarOrcamento: z.boolean().default(true),
  sincronizarAvanco: z.boolean().default(true),
  /** Pedidos de compra, contratos, medições e solicitações. */
  sincronizarSuprimentos: z.boolean().default(true),
  /**
   * Previsão do contas a pagar que o ERP não liga a nenhum pedido ou contrato, mas é do mesmo fornecedor:
   * "descobrir" desconta do saldo e avisa na tela; "descontar" é a mesma compra; "somar" é outra compra.
   */
  previsoesSemVinculo: z.enum(["descobrir", "descontar", "somar"]).default("descobrir"),
  /** Carga histórica: quantos meses de avanço físico buscar (uma consulta BULK por mês e por obra). */
  mesesAvanco: z.number().int().min(1).max(24).default(3),
  /** Cria no EVCO as categorias que o ERP usa (plano financeiro) e que ainda não existem. */
  criarCategoriasAutomaticamente: z.boolean().default(true),
  /** Eventos de webhook a registrar no ERP (nomes conforme a documentação de eventos do ERP). */
  eventosWebhook: z.array(z.string().min(1)).default([]),
});

export type ConfigIntegracao = z.infer<typeof configIntegracaoSchema>;

/** Lê o jsonb do banco aplicando os padrões. Config inválida cai nos padrões (nunca quebra a sincronização). */
export function lerConfig(bruto: unknown): ConfigIntegracao {
  const r = configIntegracaoSchema.safeParse(bruto ?? {});
  return r.success ? r.data : configIntegracaoSchema.parse({});
}

/** Cron (UTC) aceito para o agendamento: 5 campos, caracteres comuns, sem surpresas. */
export const CRON_VALIDO = /^[\d*/,\-]+( [\d*/,\-]+){4}$/;

/** Opções de agendamento oferecidas na tela (horário de Brasília = UTC−3). */
export const AGENDAMENTOS = [
  { value: "manual", label: "Somente manual", cron: null },
  { value: "6h", label: "A cada 6 horas", cron: "0 */6 * * *" },
  { value: "diaria", label: "Todo dia às 03:00 (Brasília)", cron: "0 6 * * *" },
  { value: "util", label: "Dias úteis às 07:00 e 13:00 (Brasília)", cron: "0 10,16 * * 1-5" },
] as const;
