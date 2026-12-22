import { z } from "zod";
import { mesValido } from "@/features/dashboards/periodo";

/** O que o RGO mensal lê da URL. Valor inválido é descartado. */
export const filtrosRgoSchema = z.object({
  obra: z.uuid().optional().catch(undefined),
  mes: z.string().refine(mesValido).optional().catch(undefined),
  ano: z.string().regex(/^\d{4}$/).optional().catch(undefined),
});

export type FiltrosRgo = z.infer<typeof filtrosRgoSchema>;
