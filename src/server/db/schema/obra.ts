import { sql } from "drizzle-orm";
import {
  bigint,
  char,
  check,
  date,
  foreignKey,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { timestamps } from "./_helpers";
import { organization, user } from "./auth";
import { obraStatus } from "./enums";

export const obra = pgTable(
  "obra",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    empresaId: text("empresa_id")
      .notNull()
      .references(() => organization.id, { onDelete: "restrict" }),
    codigo: text("codigo").notNull(),
    nome: text("nome").notNull(),
    status: obraStatus("status").notNull().default("planejada"),
    dataInicio: date("data_inicio", { mode: "string" }),
    dataFimPrevista: date("data_fim_prevista", { mode: "string" }),
    cidade: text("cidade"),
    uf: char("uf", { length: 2 }),
    /** Valor do contrato (ou das vendas previstas). Nulo = usa o que já foi e o que será recebido. */
    receitaContratadaCentavos: bigint("receita_contratada_centavos", { mode: "number" }),
    /** Última vez que os lançamentos desta obra foram lidos do ERP por inteiro. */
    erpLidoEm: timestamp("erp_lido_em", { withTimezone: true }),
    /** Última vez que os pedidos e contratos foram lidos por inteiro. Nulo = o comprometido ainda não os tem. */
    suprimentosLidoEm: timestamp("suprimentos_lido_em", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("obra_empresa_codigo_uidx").on(t.empresaId, t.codigo),
    index("obra_empresa_idx").on(t.empresaId),
    check("obra_receita_nao_negativa", sql`${t.receitaContratadaCentavos} >= 0`),
    // Alvo das chaves estrangeiras compostas das tabelas filhas: garante o mesmo empresa_id.
    unique("obra_id_empresa_uq").on(t.id, t.empresaId),
  ],
);

/** Obras liberadas a um usuário com papel "cliente". */
export const obraAcesso = pgTable(
  "obra_acesso",
  {
    usuarioId: text("usuario_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    obraId: uuid("obra_id").notNull(),
    empresaId: text("empresa_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.usuarioId, t.obraId] }),
    foreignKey({
      columns: [t.obraId, t.empresaId],
      foreignColumns: [obra.id, obra.empresaId],
      name: "obra_acesso_obra_empresa_fk",
    }).onDelete("cascade"),
    index("obra_acesso_obra_idx").on(t.obraId),
  ],
);
