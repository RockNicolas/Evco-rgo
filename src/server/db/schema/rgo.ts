import { sql } from "drizzle-orm";
import { check, date, foreignKey, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { timestamps } from "./_helpers";
import { obra } from "./obra";

/**
 * RGO mensal: os meses que uma obra já fechou. Mês aberto não tem linha aqui, a tela calcula na hora.
 *
 * O papel do app só pode alterar o comentário (ver drizzle/0016_rls_rgo.sql): os números de um mês fechado só saem
 * daqui reabrindo o mês, que apaga a linha e fica na auditoria.
 */
export const rgoMensal = pgTable(
  "rgo_mensal",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    empresaId: text("empresa_id").notNull(),
    obraId: uuid("obra_id").notNull(),
    /** Primeiro dia do mês. */
    mes: date("mes", { mode: "string" }).notNull(),
    /** Os números do dia do fechamento: features/rgo/foto.ts. */
    foto: jsonb("foto").notNull(),
    comentario: text("comentario"),
    fechadoEm: timestamp("fechado_em", { withTimezone: true }).notNull().defaultNow(),
    /** Nome de quem fechou, como era no dia. Quem é a pessoa está na auditoria. */
    fechadoPor: text("fechado_por").notNull(),
    ...timestamps,
  },
  (t) => [
    foreignKey({ columns: [t.obraId, t.empresaId], foreignColumns: [obra.id, obra.empresaId], name: "rgo_mensal_obra_empresa_fk" }).onDelete("cascade"),
    uniqueIndex("rgo_mensal_obra_mes_uidx").on(t.obraId, t.mes),
    check("rgo_mensal_mes_dia_1", sql`extract(day from ${t.mes}) = 1`),
  ],
);
