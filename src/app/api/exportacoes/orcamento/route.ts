import { can } from "@/features/auth/policies";
import { getContextOrNull } from "@/features/auth/session";
import { respostaArquivo, respostaErro } from "@/features/exportacoes/arquivos";
import { dataParaArquivo, nomeDeArquivo } from "@/features/exportacoes/meta";
import { gerarOrcamentoXlsx } from "@/features/exportacoes/orcamento-xlsx";
import { registrarExportacao } from "@/features/exportacoes/service";
import { filtrosOrcamentoSchema } from "@/features/resultado/filtros";
import { orcamentoParaExportar } from "@/features/resultado/orcamento";
import { CUSTO_NATUREZA_LABEL } from "@/lib/domain";

export const runtime = "nodejs";

/** Exporta para Excel o orçamento de UMA obra: todas as etapas e todos os itens, com os filtros da tela. */
export async function GET(request: Request) {
  const ctx = await getContextOrNull();
  if (!ctx) return respostaErro(401, "Faça login para exportar.");
  if (!can(ctx, "exportar", "relatorio")) return respostaErro(403, "Você não tem permissão para exportar.");

  try {
    const filtros = filtrosOrcamentoSchema.parse(Object.fromEntries(new URL(request.url).searchParams));
    if (!filtros.obra) return respostaErro(400, "Informe a obra.");
    const dados = await orcamentoParaExportar(ctx, filtros);
    if (!dados) return respostaErro(404, "Obra não encontrada.");

    const { obra, unidade } = dados;
    const geradoEm = new Date();
    const arquivo = await gerarOrcamentoXlsx(dados, {
      titulo: `Orçamento da obra ${obra.codigo}`,
      geradoEm,
      usuario: ctx.nome,
      filtros: [
        { rotulo: "Empresa", valor: obra.empresaNome },
        { rotulo: "Obra", valor: `${obra.codigo} ${obra.nome}` },
        { rotulo: "Unidade", valor: unidade?.nome ?? "Todas" },
        { rotulo: "Custo", valor: filtros.custo ? CUSTO_NATUREZA_LABEL[filtros.custo] : "Todos" },
      ],
    });

    await registrarExportacao(ctx, {
      empresaId: obra.empresaId,
      entidade: "orcamento",
      entidadeId: obra.id,
      resumo: `Orçamento exportado em XLSX: ${obra.codigo} (${dados.etapas.length} etapa(s), ${dados.itens.length} item(ns))`,
      depois: { formato: "xlsx", unidade: unidade?.codigo, custo: filtros.custo, itens: dados.itens.length },
    });
    return respostaArquivo(arquivo, nomeDeArquivo(["orcamento", obra.codigo, dataParaArquivo(geradoEm)], "xlsx"), "xlsx");
  } catch (erro) {
    console.error("[exportacao] orcamento:", erro instanceof Error ? erro.message : erro);
    return respostaErro(500, "Não foi possível gerar a planilha. Tente novamente.");
  }
}
