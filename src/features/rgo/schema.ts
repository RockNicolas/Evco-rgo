import { z } from "zod";
import { mesValido } from "@/features/dashboards/periodo";

export const mesDaObraSchema = z.object({
  obraId: z.uuid(),
  mes: z.string().refine(mesValido, "Mês inválido"),
});

export const LIMITE_DO_COMENTARIO = 2000;

export const comentarioSchema = z.object({
  comentario: z.string().trim().max(LIMITE_DO_COMENTARIO, `Use até ${LIMITE_DO_COMENTARIO.toLocaleString("pt-BR")} letras`),
});

export const fecharMesSchema = mesDaObraSchema.extend(comentarioSchema.shape);

export type MesDaObra = z.infer<typeof mesDaObraSchema>;
export type ComentarioInput = z.infer<typeof comentarioSchema>;
export type FecharMesInput = z.infer<typeof fecharMesSchema>;
