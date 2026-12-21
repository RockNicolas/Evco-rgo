import { z } from "zod";
import { can } from "@/features/auth/policies";
import { getContextOrNull } from "@/features/auth/session";
import { respostaArquivo, respostaErro } from "@/features/exportacoes/arquivos";
import { gerarLancamentosXlsx } from "@/features/exportacoes/lancamentos-xlsx";
import { dataParaArquivo, descreverFiltrosLancamentos, nomeDeArquivo } from "@/features/exportacoes/meta";
import { registrarExportacao } from "@/features/exportacoes/service";
import { filtrosLancamentoSchema } from "@/features/lancamentos/schema";
import { LIMITE_EXPORTACAO_LANCAMENTOS, listarLancamentosParaExportar } from "@/features/lancamentos/service";
import { buscarObra } from "@/features/obras/service";

export const runtime = "nodejs";

/**
 * Exporta para Excel os lançamentos de UMA obra, com os mesmos filtros da lista (sem paginar).
 * Cada perfil só exporta obras que já enxerga; acima do limite de linhas, pede para refinar os filtros.
 */
export async function GET(request: Request) {
  const ctx = await getContextOrNull();
  if (!ctx) return respostaErro(401, "Faça login para exportar.");
  if (!can(ctx, "exportar", "relatorio")) return respostaErro(403, "Você não tem permissão para exportar.");

  const params = Object.fromEntries(new URL(request.url).searchParams);
  const obraId = z.uuid().safeParse(params.obra);
  if (!obraId.success) return respostaErro(400, "Informe a obra.");

  try {
    const obra = await buscarObra(ctx, obraId.data);
    if (!obra) return respostaErro(404, "Obra não encontrada.");

    const filtros = filtrosLancamentoSchema.parse(params);
    const dados = await listarLancamentosParaExportar(ctx, obra.id, filtros);
    if (dados.excedeLimite) {
      return respostaErro(
        413,
        `São ${dados.total.toLocaleString("pt-BR")} lançamentos: o limite é ${LIMITE_EXPORTACAO_LANCAMENTOS.toLocaleString("pt-BR")} por exportação. Refine os filtros (período, tipo, busca).`,
      );
    }

    const geradoEm = new Date();
    const meta = { titulo: `Lançamentos — ${obra.codigo}`, geradoEm, usuario: ctx.nome, filtros: descreverFiltrosLancamentos(obra, filtros) };
    const arquivo = await gerarLancamentosXlsx(dados.rows, dados, meta);

    await registrarExportacao(ctx, {
      empresaId: obra.empresaId,
      entidade: "lancamento",
      entidadeId: obra.id,
      resumo: `Lançamentos exportados em XLSX: ${obra.codigo} (${dados.rows.length} linha(s))`,
      depois: { formato: "xlsx", linhas: dados.rows.length, filtros: { ...filtros, pagina: undefined } },
    });

    return respostaArquivo(arquivo, nomeDeArquivo(["lancamentos", obra.codigo, dataParaArquivo(geradoEm)], "xlsx"), "xlsx");
  } catch (erro) {
    console.error("[exportacao] lancamentos:", erro instanceof Error ? erro.message : erro);
    return respostaErro(500, "Não foi possível gerar a planilha. Tente novamente.");
  }
}
