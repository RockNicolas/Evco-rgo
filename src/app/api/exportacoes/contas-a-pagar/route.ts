import { exportarContas } from "@/features/exportacoes/rota-contas";

export const runtime = "nodejs";

export const GET = (request: Request): Promise<Response> => exportarContas(request, "a_pagar");
