"use server";

import { hojeEmSaoPaulo } from "@/features/dashboards/periodo";
import type { ActionResult } from "@/lib/action-result";
import { adminAction } from "@/server/actions";
import { fecharMesSchema, mesDaObraSchema } from "./schema";
import { comentarMes, fecharMes, reabrirMes } from "./service";

const TELA = { revalidate: ["/rgo-mensal"] };

export const fecharMesAction = async (input: unknown): Promise<ActionResult<{ mes: string }>> => adminAction(fecharMesSchema, input, (ctx, d) => fecharMes(ctx, d, hojeEmSaoPaulo()), TELA);

export const reabrirMesAction = async (input: unknown): Promise<ActionResult> => adminAction(mesDaObraSchema, input, reabrirMes, TELA);

export const comentarMesAction = async (input: unknown): Promise<ActionResult> => adminAction(fecharMesSchema, input, comentarMes, TELA);
