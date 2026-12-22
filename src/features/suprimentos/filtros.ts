import { z } from "zod";
import { SEM_ETAPA } from "@/features/resultado/constantes";

const pagina = z.coerce.number().int().min(1).max(10_000).catch(1);

/** Filtros da tela Suprimentos, vindos da URL. Valor inválido é descartado. */
export const filtrosSuprimentosSchema = z.object({
  obra: z.uuid().optional().catch(undefined),
  unidade: z.string().trim().min(1).max(60).optional().catch(undefined),
  etapa: z.union([z.uuid(), z.literal(SEM_ETAPA)]).optional().catch(undefined),
  /** Pedido ou contrato aberto na lista. */
  aberto: z.uuid().optional().catch(undefined),
  /** Página de cada lista. */
  pedidos: pagina,
  contratos: pagina,
  solicitacoes: pagina,
});

export type FiltrosSuprimentos = z.infer<typeof filtrosSuprimentosSchema>;
