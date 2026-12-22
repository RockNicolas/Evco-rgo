import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { timestamps } from "./_helpers";
import { lancamentoClasse, lancamentoSituacao, lancamentoTipo, origem } from "./enums";
import { importacao } from "./importacao";
import { integracao } from "./integracao";
import { obra } from "./obra";
import { categoria, etapa } from "./planejamento";

/**
 * Fato financeiro: custo ou receita de uma obra.
 * - situacao: realizado = pago/recebido (incorrido); a_realizar = em aberto.
 *   Pago e a pagar = realizado + a_realizar (custos). O comprometido soma ainda o saldo de pedidos e contratos
 *   (ver compromisso e features/resultado).
 * - classe: só "operacional" entra na margem; aporte/adiantamento/devolução são movimentos de caixa.
 * - Idempotência: (empresa, origem, integração, id_origem) é único; reimportar/ressincronizar
 *   atualiza a linha existente.
 */
export const lancamento = pgTable(
  "lancamento",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    empresaId: text("empresa_id").notNull(),
    obraId: uuid("obra_id").notNull(),
    etapaId: uuid("etapa_id"),
    categoriaId: uuid("categoria_id").notNull(),
    tipo: lancamentoTipo("tipo").notNull(),
    situacao: lancamentoSituacao("situacao").notNull().default("realizado"),
    classe: lancamentoClasse("classe").notNull().default("operacional"),
    /** Título de previsão (sem nota fiscal), para separar nas faixas de contas a pagar. */
    isPrevisao: boolean("is_previsao").notNull().default(false),
    /** Centavos; negativo é estorno. Nunca float. */
    valorCentavos: bigint("valor_centavos", { mode: "number" }).notNull(),
    dataCompetencia: date("data_competencia", { mode: "string" }).notNull(),
    dataVencimento: date("data_vencimento", { mode: "string" }),
    dataLiquidacao: date("data_liquidacao", { mode: "string" }),
    contraparte: text("contraparte"),
    documento: text("documento"),
    descricao: text("descricao"),
    /**
     * Título e parcela no ERP. No Sienge o número da parcela se repete a cada título (1, 2, 3...),
     * então os dois juntos é que identificam o documento.
     */
    titulo: text("titulo"),
    parcela: text("parcela"),
    /** Nome do tipo da baixa no ERP (Pagamento, Adiantamento...). Nulo no que está em aberto. */
    tipoBaixa: text("tipo_baixa"),
    /** false = quitado sem entrar nem sair dinheiro (ex.: abatimento de adiantamento). */
    movimentaCaixa: boolean("movimenta_caixa").notNull().default(true),
    /** Código do credor no ERP: o mesmo do fornecedor dos pedidos e contratos. */
    credorOrigem: text("credor_origem"),
    /** Módulo do ERP que gerou o título (no Sienge: AC = compras, ME = medições, CP = financeiro...). */
    moduloOrigem: text("modulo_origem"),
    origem: origem("origem").notNull().default("manual"),
    integracaoId: uuid("integracao_id"),
    importacaoId: uuid("importacao_id"),
    idOrigem: text("id_origem"),
    ...timestamps,
  },
  (t) => [
    foreignKey({
      columns: [t.obraId, t.empresaId],
      foreignColumns: [obra.id, obra.empresaId],
      name: "lancamento_obra_empresa_fk",
    }),
    foreignKey({
      columns: [t.etapaId, t.obraId],
      foreignColumns: [etapa.id, etapa.obraId],
      name: "lancamento_etapa_fk",
    }),
    foreignKey({
      columns: [t.categoriaId, t.empresaId],
      foreignColumns: [categoria.id, categoria.empresaId],
      name: "lancamento_categoria_fk",
    }),
    foreignKey({
      columns: [t.integracaoId, t.empresaId],
      foreignColumns: [integracao.id, integracao.empresaId],
      name: "lancamento_integracao_fk",
    }),
    foreignKey({
      columns: [t.importacaoId, t.empresaId],
      foreignColumns: [importacao.id, importacao.empresaId],
      name: "lancamento_importacao_fk",
    }),
    check("lancamento_valor_nao_zero", sql`${t.valorCentavos} <> 0`),
    index("lancamento_obra_data_idx").on(t.empresaId, t.obraId, t.dataCompetencia),
    index("lancamento_obra_situacao_venc_idx").on(t.obraId, t.situacao, t.dataVencimento),
    index("lancamento_importacao_idx").on(t.importacaoId),
    index("lancamento_obra_liquidacao_idx").on(t.obraId, t.dataLiquidacao),
    // Varredura da sincronização: todas as linhas de uma parcela do ERP.
    index("lancamento_titulo_idx").on(t.integracaoId, t.tipo, t.titulo, t.parcela).where(sql`${t.titulo} is not null`),
    // Alvo da chave estrangeira composta da apropriação (mesma obra e mesma empresa).
    unique("lancamento_id_obra_empresa_uq").on(t.id, t.obraId, t.empresaId),
    uniqueIndex("lancamento_origem_uidx")
      .on(
        t.empresaId,
        t.origem,
        sql`coalesce(${t.integracaoId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
        t.idOrigem,
      )
      .where(sql`${t.idOrigem} is not null`),
  ],
);

/**
 * Apropriação de um lançamento ao orçamento: quanto do valor vai para cada unidade construtiva e
 * item. A soma das fatias é o valor do lançamento. Sem linhas aqui = lançado direto no financeiro,
 * sem item de orçamento ("sem apropriação").
 */
export const lancamentoApropriacao = pgTable(
  "lancamento_apropriacao",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    empresaId: text("empresa_id").notNull(),
    obraId: uuid("obra_id").notNull(),
    lancamentoId: uuid("lancamento_id").notNull(),
    /** Vazio = o ERP não informou a unidade. */
    unidadeCodigo: text("unidade_codigo").notNull().default(""),
    unidadeNome: text("unidade_nome"),
    /** Item do orçamento, como veio da origem (id ou código da EDT). Vazio = não informado. */
    itemCodigo: text("item_codigo").notNull().default(""),
    itemNome: text("item_nome"),
    /** Percentual informado na origem, sobre a parcela inteira, em pontos-base. */
    percentualBps: integer("percentual_bps"),
    /** Centavos desta fatia. */
    valorCentavos: bigint("valor_centavos", { mode: "number" }).notNull(),
    ...timestamps,
  },
  (t) => [
    foreignKey({
      columns: [t.lancamentoId, t.obraId, t.empresaId],
      foreignColumns: [lancamento.id, lancamento.obraId, lancamento.empresaId],
      name: "apropriacao_lancamento_fk",
    })
      .onDelete("cascade")
      .onUpdate("cascade"),
    uniqueIndex("apropriacao_unica_uidx").on(t.lancamentoId, t.unidadeCodigo, t.itemCodigo),
    index("apropriacao_obra_item_idx").on(t.obraId, t.unidadeCodigo, t.itemCodigo),
  ],
);

/**
 * Baixa que quitou a parcela sem pagamento: cancelamento, substituição da previsão pela nota,
 * abatimento... Não entra em pago, comprometido nem margem; fica guardada para explicar a diferença
 * entre o que o ERP mostra como baixado e o que saiu (ou entrou) de verdade.
 */
export const baixaSemPagamento = pgTable(
  "baixa_sem_pagamento",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    empresaId: text("empresa_id").notNull(),
    obraId: uuid("obra_id").notNull(),
    integracaoId: uuid("integracao_id").notNull(),
    tipo: lancamentoTipo("tipo").notNull(),
    titulo: text("titulo").notNull(),
    parcela: text("parcela").notNull(),
    /** Nome do tipo da baixa no ERP. */
    tipoBaixa: text("tipo_baixa").notNull(),
    dataBaixa: date("data_baixa", { mode: "string" }),
    valorCentavos: bigint("valor_centavos", { mode: "number" }).notNull(),
    contraparte: text("contraparte"),
    /** Código do credor no ERP. */
    credorOrigem: text("credor_origem"),
    documento: text("documento"),
    idOrigem: text("id_origem").notNull(),
    ...timestamps,
  },
  (t) => [
    foreignKey({ columns: [t.obraId, t.empresaId], foreignColumns: [obra.id, obra.empresaId], name: "baixa_obra_empresa_fk" }).onDelete("cascade"),
    foreignKey({ columns: [t.integracaoId, t.empresaId], foreignColumns: [integracao.id, integracao.empresaId], name: "baixa_integracao_fk" }).onDelete("cascade"),
    uniqueIndex("baixa_origem_uidx").on(t.integracaoId, t.idOrigem),
    index("baixa_obra_data_idx").on(t.obraId, t.tipo, t.dataBaixa),
    index("baixa_titulo_idx").on(t.integracaoId, t.tipo, t.titulo, t.parcela),
  ],
);
