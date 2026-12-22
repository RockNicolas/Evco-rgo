import { z } from "zod";

/**
 * Formato das respostas da API do Sienge (conforme os OpenAPI publicados em
 * api.sienge.com.br/docs: enterprise-v1, bulk-data-outcome-v1, bulk-data-income-v1,
 * bulk-data-building-cost-estimations-v1, purchase-orders-v1, purchase-requests-v1, contracts-v1 e
 * measurement-v1). Só os campos usados; o resto é ignorado.
 * Tudo é tolerante a nulo: o Sienge omite campos vazios, e uma parcela com dado estranho não pode
 * derrubar o lote inteiro (cada item é validado sozinho).
 */
const n = z.number().nullish();
const s = z.string().nullish();
const b = z.boolean().nullish();
/** Código que a documentação ora declara como texto, ora como número. */
const codigo = z.union([z.string(), z.number()]).nullish();

export const empreendimentoSchema = z.looseObject({
  id: z.number(),
  name: s,
  commercialName: s,
  type: s,
  companyId: n,
  companyName: s,
});
export type Empreendimento = z.infer<typeof empreendimentoSchema>;

export const paginaEmpreendimentosSchema = z.looseObject({
  resultSetMetadata: z.looseObject({ count: z.number(), offset: z.number().nullish(), limit: z.number().nullish() }),
  results: z.array(z.unknown()),
});

const apropriacaoFinanceira = z.looseObject({
  costCenterId: n,
  costCenterName: s,
  financialCategoryId: s,
  financialCategoryName: s,
  financialCategoryType: s,
  /** Percentual (0–100) da parcela apropriado a este centro de custo/plano financeiro. */
  financialCategoryRate: n,
});

/** Apropriação ao orçamento: obra, unidade construtiva, item e o percentual (0–100) da parcela. */
const apropriacaoObra = z.looseObject({
  buildingId: n,
  buildingName: s,
  buildingUnitId: codigo,
  buildingUnitName: s,
  costEstimationSheetId: codigo,
  costEstimationSheetName: s,
  rate: n,
});

const baixa = z.looseObject({
  operationTypeId: n,
  operationTypeName: s,
  sequencialNumber: n,
  grossAmount: n,
  netAmount: n,
  paymentDate: s,
  calculationDate: s,
});

/** Parcela do contas a pagar (bulk-data /outcome). */
export const parcelaPagarSchema = z.looseObject({
  billId: z.number(),
  installmentId: z.number(),
  creditorId: codigo,
  creditorName: s,
  /** Módulo que gerou o título: AC = Administração de Compras, ME = Contratos e Medições, CP = Contas a Pagar... */
  originId: s,
  documentIdentificationId: s,
  documentNumber: s,
  /** Documento de previsão financeira: preenchido nos títulos de previsão. */
  forecastDocument: s,
  originalAmount: n,
  balanceAmount: n,
  dueDate: s,
  issueDate: s,
  /** Data de competência. */
  billDate: s,
  paymentsCategories: z.array(apropriacaoFinanceira).nullish(),
  buildingsCosts: z.array(apropriacaoObra).nullish(),
  payments: z.array(baixa).nullish(),
});
export type ParcelaPagar = z.infer<typeof parcelaPagarSchema>;

const recibo = z.looseObject({
  operationTypeId: n,
  operationTypeName: s,
  sequencialNumber: n,
  grossAmount: n,
  netAmount: n,
  paymentDate: s,
  calculationDate: s,
});

/** Parcela do contas a receber (bulk-data /income). */
export const parcelaReceberSchema = z.looseObject({
  billId: z.number(),
  installmentId: z.number(),
  clientName: s,
  documentIdentificationId: s,
  documentNumber: s,
  /** "Informa se tem ou não Documento de Previsão". */
  documentForecast: s,
  originalAmount: n,
  balanceAmount: n,
  dueDate: s,
  issueDate: s,
  billDate: s,
  receiptsCategories: z.array(apropriacaoFinanceira).nullish(),
  receipts: z.array(recibo).nullish(),
});
export type ParcelaReceber = z.infer<typeof parcelaReceberSchema>;

export const respostaBulkSchema = z.looseObject({ data: z.array(z.unknown()) });

const precoPorTipo = z.looseObject({ category: s, totalPrice: n });

/** Item de orçamento (bulk-data /building-cost-estimation-items). */
export const itemOrcamentoSchema = z.looseObject({
  buildingId: z.number(),
  buildingName: s,
  versionNumber: n,
  buildingUnitId: codigo,
  buildingUnitName: s,
  /** Identificador imutável do item dentro da planilha da unidade construtiva. */
  id: codigo,
  /** Posição na EDT, ex.: "01.02.003". */
  wbsCode: s,
  /** Nulo nos itens agrupadores (etapas/subetapas). */
  workItemId: n,
  description: s,
  unitOfMeasure: s,
  quantity: n,
  totalPrice: n,
  pricesByCategory: z.array(precoPorTipo).nullish(),
  scheduledPercentComplete: n,
  percentComplete: n,
  /** Presente apenas no objeto extra de erro ao final da lista. */
  "api-error": s,
});
export type ItemOrcamento = z.infer<typeof itemOrcamentoSchema>;

// ---------- Suprimentos ----------

/** Pedido de compra (/purchase-orders). */
export const pedidoSchema = z.looseObject({
  id: z.number(),
  /** Número como a empresa configurou no Sienge (parâmetro 415). */
  formattedPurchaseOrderId: codigo,
  /** PENDING, PARTIALLY_DELIVERED, FULLY_DELIVERED ou CANCELED. */
  status: s,
  authorized: b,
  disapproved: b,
  /** Algum item com entrega em atraso. */
  deliveryLate: b,
  /** IN_INCLUSION, CONSISTENT ou INCONSISTENT. */
  consistent: s,
  supplierId: codigo,
  buildingId: n,
  date: s,
  /** Número do título de previsão que o pedido gerou no contas a pagar. */
  forecastBillId: n,
  totalAmount: n,
  /** Contrato de faturamento direto: o valor do pedido é descontado das medições dele. */
  directBillingDocumentId: s,
  directBillingContractNumber: codigo,
  modifiedAt: s,
});
export type Pedido = z.infer<typeof pedidoSchema>;

export const itemPedidoSchema = z.looseObject({
  itemNumber: z.number(),
  resourceDescription: s,
  quantity: n,
  unitPrice: n,
  /** Preço unitário com descontos. */
  netPrice: n,
});
export type ItemPedido = z.infer<typeof itemPedidoSchema>;

/** Programação de entrega de um item ("sheduled" é a grafia da API). */
export const entregaPedidoSchema = z.looseObject({
  sheduledDate: s,
  sheduledQuantity: n,
  deliveredQuantity: n,
  /** Saldo da entrega: zero também quando o que faltava foi cancelado. */
  openQuantity: n,
});
export type EntregaPedido = z.infer<typeof entregaPedidoSchema>;

export const apropriacaoPedidoSchema = z.looseObject({
  buildingUnitId: codigo,
  /** Posição na EDT, ex.: "08.004.001". */
  costEstimationItemReference: codigo,
  percentage: n,
});
export type ApropriacaoPedido = z.infer<typeof apropriacaoPedidoSchema>;

/** Contrato de suprimentos (/supply-contracts/all). Os totais somam todas as obras do contrato. */
export const contratoSchema = z.looseObject({
  documentId: z.string(),
  contractNumber: z.union([z.string(), z.number()]),
  supplierId: codigo,
  supplierName: s,
  /** PENDING, PARTIALLY_MEASURED, FULLY_MEASURED, RESCINDED ou COMPLETED. */
  status: s,
  statusApproval: s,
  isAuthorized: b,
  consistent: b,
  contractDate: s,
  endDate: s,
  object: s,
  /** CONTRACTOR = a empresa contrata (custo); CONTRACTED = a empresa é contratada (receita). */
  contractType: s,
  totalLaborValue: n,
  totalMaterialValue: n,
  buildings: z.array(z.looseObject({ buildingId: n })).nullish(),
});
export type Contrato = z.infer<typeof contratoSchema>;

export const obraDoContratoSchema = z.looseObject({
  buildingId: n,
  constructUnits: z.array(z.looseObject({ id: codigo, name: s })).nullish(),
});

const apropriacaoContrato = z.looseObject({
  buildingUnitId: codigo,
  /** Identificador do item do orçamento. */
  sheetItemId: codigo,
  /** Posição do item na EDT do orçamento. */
  wbsCode: s,
  percentage: n,
  quantity: n,
  measuredQuantity: n,
});

export const itemContratoSchema = z.looseObject({
  /** Os dois nulos = agrupador da planilha do contrato. */
  resourceId: n,
  workItemId: n,
  quantity: n,
  laborPrice: n,
  materialPrice: n,
  /** Vazio quando a obra apropria só no nível "obra". */
  buildingAppropriations: z.array(apropriacaoContrato).nullish(),
});
export type ItemContrato = z.infer<typeof itemContratoSchema>;

export const aditivoSchema = z.looseObject({
  documentId: z.string(),
  contractNumber: z.union([z.string(), z.number()]),
  totalLaborValue: n,
  totalMaterialValue: n,
});
export type Aditivo = z.infer<typeof aditivoSchema>;

/** Medição de contrato (/supply-contracts/measurements/all). */
export const medicaoSchema = z.looseObject({
  documentId: z.string(),
  contractNumber: z.union([z.string(), z.number()]),
  measurementNumber: z.number(),
  statusApproval: s,
  authorized: b,
  consistent: b,
  /** Liberação concluída: os títulos já existem no contas a pagar. */
  finalized: b,
  measurementDate: s,
  dueDate: s,
  totalLaborValue: n,
  totalMaterialValue: n,
  netValue: n,
  /** Quanto da medição ainda falta virar título. */
  valueToRelease: n,
});
export type Medicao = z.infer<typeof medicaoSchema>;

export const itemMedicaoSchema = z.looseObject({
  buildingUnitId: codigo,
  measuredLaborValue: n,
  measuredMaterialValue: n,
  buildingAppropriations: z.array(z.looseObject({ buildingUnitId: codigo, sheetItemId: codigo, percentage: n })).nullish(),
});
export type ItemMedicao = z.infer<typeof itemMedicaoSchema>;

/** Liberação de uma medição (/supply-contracts/measurements/clearing). */
export const liberacaoSchema = z.looseObject({
  securityDepositBillId: n,
  exchangeBillId: n,
  bills: z.array(z.looseObject({ billId: n })).nullish(),
});

/** Item de solicitação de compra (/purchase-requests/all/items). */
export const itemSolicitacaoSchema = z.looseObject({
  purchaseRequestId: z.number(),
  itemNumber: z.number(),
  productDescription: s,
  detailDescription: s,
  quantity: n,
  /** Preço unitário estimado. */
  estimatedPrice: n,
  unitySymbol: s,
  authorized: b,
  disapproved: b,
});
export type ItemSolicitacao = z.infer<typeof itemSolicitacaoSchema>;
