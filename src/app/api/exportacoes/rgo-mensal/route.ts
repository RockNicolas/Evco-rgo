import { z } from "zod";
import { can } from "@/features/auth/policies";
import { getContextOrNull } from "@/features/auth/session";
import { hojeEmSaoPaulo } from "@/features/dashboards/periodo";
import { respostaArquivo, respostaErro } from "@/features/exportacoes/arquivos";
import { dataParaArquivo, nomeDeArquivo } from "@/features/exportacoes/meta";
import { gerarRgoPdf } from "@/features/exportacoes/rgo-pdf";
import { gerarRgoXlsx } from "@/features/exportacoes/rgo-xlsx";
import { registrarExportacao } from "@/features/exportacoes/service";
import { filtrosRgoSchema } from "@/features/rgo/filtros";
import { carregarRgo } from "@/features/rgo/queries";
import { tituloDoRgo } from "@/features/rgo/textos";

export const runtime = "nodejs";

const formatoSchema = z.enum(["xlsx", "pdf"]);

/** Exporta o RGO de UM mês da obra: o fechado, com os números guardados; o aberto, com os de agora e o aviso de que ainda mudam. */
export async function GET(request: Request) {
  const ctx = await getContextOrNull();
  if (!ctx) return respostaErro(401, "Faça login para exportar.");
  if (!can(ctx, "exportar", "relatorio")) return respostaErro(403, "Você não tem permissão para exportar.");

  const params = Object.fromEntries(new URL(request.url).searchParams);
  const formato = formatoSchema.safeParse(params.formato);
  if (!formato.success) return respostaErro(400, "Informe o formato: xlsx ou pdf.");

  try {
    const filtros = filtrosRgoSchema.parse(params);
    if (!filtros.obra || !filtros.mes) return respostaErro(400, "Informe a obra e o mês.");
    const geradoEm = new Date();
    const hoje = hojeEmSaoPaulo(geradoEm);
    const { obra, rgo } = await carregarRgo(ctx, filtros, hoje);
    if (!obra) return respostaErro(404, "Obra não encontrada.");
    // A tela troca um mês que não existe pelo mais recente; um arquivo com outro mês passaria despercebido.
    if (rgo?.mes !== filtros.mes) return respostaErro(404, "Esta obra não tem RGO neste mês.");

    const titulo = tituloDoRgo(rgo.mes);
    const meta = { titulo, geradoEm, usuario: ctx.nome, filtros: [{ rotulo: "Obra", valor: `${obra.nome} (${obra.codigo})` }, { rotulo: "Empresa", valor: obra.empresaNome }] };
    const arquivo = formato.data === "pdf" ? await gerarRgoPdf(rgo, hoje, meta) : await gerarRgoXlsx(rgo, hoje, meta);

    const fechado = rgo.fechamento !== null;
    await registrarExportacao(ctx, {
      empresaId: obra.empresaId,
      entidade: "rgo_mensal",
      entidadeId: obra.id,
      resumo: `${titulo} exportado em ${formato.data.toUpperCase()}: ${obra.codigo} (mês ${fechado ? "fechado" : "aberto"})`,
      depois: { formato: formato.data, mes: rgo.mes, fechado },
    });
    // O fechado é sempre o mesmo arquivo; o aberto leva a data, porque amanhã os números podem ser outros.
    return respostaArquivo(arquivo, nomeDeArquivo(["rgo", obra.codigo, rgo.mes, ...(fechado ? [] : ["aberto", dataParaArquivo(geradoEm)])], formato.data), formato.data);
  } catch (erro) {
    console.error("[exportacao] rgo-mensal:", erro instanceof Error ? erro.message : erro);
    return respostaErro(500, "Não foi possível gerar o relatório. Tente novamente.");
  }
}
