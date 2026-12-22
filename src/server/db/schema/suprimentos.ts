import { bigint, boolean, date, doublePrecision, foreignKey, index, integer, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { timestamps } from "./_helpers";
import { compraSituacao, compromissoTipo } from "./enums";
import { integracao } from "./integracao";
import { obra } from "./obra";

/**
 * Compra assumida com um fornecedor: pedido de compra ou contrato em aberto. Uma linha por pedido e uma por
 * contrato EM CADA OBRA (o mesmo contrato pode atender várias).
 *
 * `saldo` é o que falta entregar ou medir. `conta` é a parte dele que soma no comprometido: o saldo menos o que o
 * contas a pagar já tem da mesma compra (título de previsão e adiantamento). Quem calcula é
 * `features/suprimentos/conta.ts`; as telas só leem o resultado.
 */
export const compromisso = pgTable(
  "compromisso",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    empresaId: text("empresa_id").notNull(),
    obraId: uuid("obra_id").notNull(),
    integracaoId: uuid("integracao_id").notNull(),
    /** Código da obra no ERP: várias podem formar uma obra do EVCO. */
    obraOrigem: text("obra_origem").notNull(),
    tipo: compromissoTipo("tipo").notNull(),
    idOrigem: text("id_origem").notNull(),
    /** Número como a pessoa conhece: "PC/1182", "CT 14". */
    numero: text("numero").notNull(),
    /** Código do fornecedor no ERP: o mesmo do credor dos títulos. */
    fornecedorOrigem: text("fornecedor_origem"),
    fornecedor: text("fornecedor"),
    /** Materiais do pedido ou objeto do contrato. */
    descricao: text("descricao"),
    data: date("data", { mode: "string" }),
    /** Próxima entrega do pedido ou fim da vigência do contrato. */
    prazo: date("prazo", { mode: "string" }),
    situacao: compraSituacao("situacao").notNull(),
    /** Já houve entrega ou medição. */
    iniciado: boolean("iniciado").notNull().default(false),
    /** O ERP marcou entrega em atraso. */
    atrasado: boolean("atrasado").notNull().default(false),
    /** Valor contratado nesta obra. */
    valorCentavos: bigint("valor_centavos", { mode: "number" }).notNull(),
    saldoCentavos: bigint("saldo_centavos", { mode: "number" }).notNull(),
    /** Parte do saldo do contrato que já foi medida e ainda não virou título. */
    aLiberarCentavos: bigint("a_liberar_centavos", { mode: "number" }).notNull().default(0),
    /** Título de previsão que o ERP gerou para o pedido. */
    tituloPrevisao: text("titulo_previsao"),
    /** Contrato: ele mesmo, ex.: "CT/14". Pedido com faturamento direto: o contrato de onde o valor é descontado. */
    contrato: text("contrato"),
    /** Aditivos do contrato nesta obra, para mostrar. */
    aditivos: integer("aditivos").notNull().default(0),
    aditivosCentavos: bigint("aditivos_centavos", { mode: "number" }).notNull().default(0),

    /** Do saldo ao comprometido: o que já está no contas a pagar sai da soma. */
    previstoCentavos: bigint("previsto_centavos", { mode: "number" }).notNull().default(0),
    /** Parte de `previsto` descontada sem certeza de que é a mesma compra. */
    duvidaCentavos: bigint("duvida_centavos", { mode: "number" }).notNull().default(0),
    adiantadoCentavos: bigint("adiantado_centavos", { mode: "number" }).notNull().default(0),
    /** Saldo do pedido que já está dentro do saldo do contrato. */
    noContratoCentavos: bigint("no_contrato_centavos", { mode: "number" }).notNull().default(0),
    contaCentavos: bigint("conta_centavos", { mode: "number" }).notNull().default(0),

    /** false = o ERP não disse (ou ainda não foi perguntado) quanto falta: aparece na tela, mas não soma. */
    saldoConhecido: boolean("saldo_conhecido").notNull().default(true),
    /** false = só o cabeçalho foi lido; itens e entregas ficam para a próxima sincronização. */
    detalhado: boolean("detalhado").notNull().default(false),
    /** O que o ERP mostrava na última leitura: se não mudou, o detalhe não é pedido de novo. */
    assinatura: text("assinatura").notNull().default(""),
    lidoEm: timestamp("lido_em", { withTimezone: true }).notNull().defaultNow(),
    ...timestamps,
  },
  (t) => [
    foreignKey({ columns: [t.obraId, t.empresaId], foreignColumns: [obra.id, obra.empresaId], name: "compromisso_obra_empresa_fk" }).onDelete("cascade"),
    foreignKey({ columns: [t.integracaoId, t.empresaId], foreignColumns: [integracao.id, integracao.empresaId], name: "compromisso_integracao_fk" }).onDelete("cascade"),
    uniqueIndex("compromisso_origem_uidx").on(t.integracaoId, t.idOrigem),
    unique("compromisso_id_obra_empresa_uq").on(t.id, t.obraId, t.empresaId),
    index("compromisso_obra_idx").on(t.obraId, t.tipo),
  ],
);

/** Saldo do compromisso por unidade construtiva e item do orçamento. As fatias somam o saldo e a conta dele. */
export const compromissoApropriacao = pgTable(
  "compromisso_apropriacao",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    empresaId: text("empresa_id").notNull(),
    obraId: uuid("obra_id").notNull(),
    compromissoId: uuid("compromisso_id").notNull(),
    /** Vazio = o ERP não informou a unidade. */
    unidadeCodigo: text("unidade_codigo").notNull().default(""),
    unidadeNome: text("unidade_nome"),
    /** Item do orçamento, como veio da origem (id ou código da EDT). Vazio = não informado. */
    itemCodigo: text("item_codigo").notNull().default(""),
    saldoCentavos: bigint("saldo_centavos", { mode: "number" }).notNull(),
    contaCentavos: bigint("conta_centavos", { mode: "number" }).notNull().default(0),
    ...timestamps,
  },
  (t) => [
    foreignKey({
      columns: [t.compromissoId, t.obraId, t.empresaId],
      foreignColumns: [compromisso.id, compromisso.obraId, compromisso.empresaId],
      name: "compromisso_apropriacao_fk",
    })
      .onDelete("cascade")
      .onUpdate("cascade"),
    uniqueIndex("compromisso_apropriacao_uidx").on(t.compromissoId, t.unidadeCodigo, t.itemCodigo),
    index("compromisso_apropriacao_obra_idx").on(t.obraId),
  ],
);

/** Medição de um contrato: baixa o saldo dele e, quando liberada, gera os títulos a pagar. */
export const medicao = pgTable(
  "medicao",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    empresaId: text("empresa_id").notNull(),
    obraId: uuid("obra_id").notNull(),
    compromissoId: uuid("compromisso_id").notNull(),
    numero: integer("numero").notNull(),
    data: date("data", { mode: "string" }),
    vencimento: date("vencimento", { mode: "string" }),
    valorCentavos: bigint("valor_centavos", { mode: "number" }).notNull(),
    /** Medido que ainda não virou título. */
    aLiberarCentavos: bigint("a_liberar_centavos", { mode: "number" }).notNull().default(0),
    situacao: compraSituacao("situacao").notNull(),
    /** Liberação concluída no ERP: os títulos já estão no contas a pagar. */
    finalizada: boolean("finalizada").notNull().default(false),
    /** Números dos títulos gerados pela liberação. Nulo = ainda não perguntado ao ERP. */
    titulos: text("titulos").array(),
    ...timestamps,
  },
  (t) => [
    foreignKey({ columns: [t.compromissoId, t.obraId, t.empresaId], foreignColumns: [compromisso.id, compromisso.obraId, compromisso.empresaId], name: "medicao_compromisso_fk" })
      .onDelete("cascade")
      .onUpdate("cascade"),
    uniqueIndex("medicao_numero_uidx").on(t.compromissoId, t.numero),
    index("medicao_obra_idx").on(t.obraId),
  ],
);

/** Item de uma solicitação de compra em aberto. É um pedido da obra, não uma dívida: nunca soma no comprometido. */
export const solicitacaoCompra = pgTable(
  "solicitacao_compra",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    empresaId: text("empresa_id").notNull(),
    obraId: uuid("obra_id").notNull(),
    integracaoId: uuid("integracao_id").notNull(),
    obraOrigem: text("obra_origem").notNull(),
    idOrigem: text("id_origem").notNull(),
    numero: text("numero").notNull(),
    item: integer("item").notNull(),
    descricao: text("descricao").notNull(),
    quantidade: doublePrecision("quantidade"),
    unidadeMedida: text("unidade_medida"),
    /** Preço estimado × quantidade. Nulo = o ERP não tem estimativa. */
    estimadoCentavos: bigint("estimado_centavos", { mode: "number" }),
    situacao: compraSituacao("situacao").notNull(),
    ...timestamps,
  },
  (t) => [
    foreignKey({ columns: [t.obraId, t.empresaId], foreignColumns: [obra.id, obra.empresaId], name: "solicitacao_obra_empresa_fk" }).onDelete("cascade"),
    foreignKey({ columns: [t.integracaoId, t.empresaId], foreignColumns: [integracao.id, integracao.empresaId], name: "solicitacao_integracao_fk" }).onDelete("cascade"),
    uniqueIndex("solicitacao_origem_uidx").on(t.integracaoId, t.idOrigem),
    index("solicitacao_obra_idx").on(t.obraId),
  ],
);
