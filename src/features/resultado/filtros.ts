import { z } from "zod";
import { CUSTO_NATUREZAS, type CustoNatureza } from "@/lib/domain";
import { SEM_ETAPA } from "./constantes";

const etapa = z.union([z.uuid(), z.literal(SEM_ETAPA)]);

/** Etapa aberta na tela: natureza + etapa (uma etapa sem natureza definida pode aparecer em mais de um grupo). */
const abertaSchema = z.string().transform((texto, ctx) => {
  const [natureza, id] = texto.split(":");
  const r = z.object({ natureza: z.enum(CUSTO_NATUREZAS), etapa }).safeParse({ natureza, etapa: id });
  if (r.success) return r.data;
  ctx.addIssue({ code: "custom", message: "Etapa inválida" });
  return z.NEVER;
});

export type EtapaAberta = { natureza: CustoNatureza; etapa: string };
export const chaveEtapa = (e: { natureza: CustoNatureza; etapaId: string | null }): string => `${e.natureza}:${e.etapaId ?? SEM_ETAPA}`;

/** Filtros da tela Orçamento, vindos da URL. Valor inválido é descartado. */
export const filtrosOrcamentoSchema = z.object({
  obra: z.uuid().optional().catch(undefined),
  unidade: z.string().trim().min(1).max(60).optional().catch(undefined),
  custo: z.enum(CUSTO_NATUREZAS).optional().catch(undefined),
  ver: z.enum(["etapa", "unidade"]).catch("etapa"),
  /** "nenhuma" = o usuário fechou a etapa que abre sozinha. */
  aberta: z.union([z.literal("nenhuma"), abertaSchema]).optional().catch(undefined),
  item: z.string().min(3).max(200).optional().catch(undefined),
  pagina: z.coerce.number().int().min(1).max(10_000).catch(1),
});

export type FiltrosOrcamento = z.infer<typeof filtrosOrcamentoSchema>;
