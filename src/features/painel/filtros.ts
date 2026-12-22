import { z } from "zod";
import { OBRA_STATUS } from "@/lib/domain";

/** Filtros do Painel geral, vindos da URL. Valor inválido é descartado. */
export const filtrosPainelGeralSchema = z.object({
  empresa: z.string().trim().min(1).max(120).optional().catch(undefined),
  situacao: z.enum(OBRA_STATUS).optional().catch(undefined),
});

export type FiltrosPainelGeral = z.infer<typeof filtrosPainelGeralSchema>;
