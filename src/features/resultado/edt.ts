import { type SQL, sql } from "drizzle-orm";

/**
 * O mesmo item do orçamento chega escrito de dois jeitos: "01.002.003" na planilha orçamentária e
 * "1.002.003" (sem a máscara) na apropriação do título. Para comparar, cada nível perde os zeros à
 * esquerda. As duas versões abaixo precisam dizer a mesma coisa.
 */
export const normalizarEdt = (codigo: string): string => codigo.trim().replace(/(^|\.)0+(?=\d)/g, "$1");

export const edtSql = (coluna: SQL): SQL => sql`regexp_replace(btrim(${coluna}), '(^|\\.)0+(?=[0-9])', '\\1', 'g')`;
