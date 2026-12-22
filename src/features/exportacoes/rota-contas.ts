import { z } from "zod";
import { can } from "@/features/auth/policies";
import { getContextOrNull } from "@/features/auth/session";
import { COLUNAS_COM_NOMES } from "@/features/contas/colunas";
import { filtrosAPagarSchema, resolverPagas } from "@/features/contas/filtros";
import { LIMITES_CONTAS } from "@/features/contas/queries";
import { hojeEmSaoPaulo } from "@/features/dashboards/periodo";
import { paramsDaUrl, umValorPorParam } from "@/lib/url";
import { respostaArquivo, respostaErro } from "./arquivos";
import { type PedidoDeContas, montarRelatorioDeContas } from "./contas";
import { gerarContasPdf } from "./contas-pdf";
import { gerarContasXlsx } from "./contas-xlsx";
import { dataParaArquivo, nomeDeArquivo } from "./meta";
import { empresaDaAuditoria, registrarExportacao } from "./service";

const formatoSchema = z.enum(["xlsx", "pdf"]);

/**
 * Exporta Contas a pagar ou Contas pagas com os MESMOS números e filtros da tela, sem paginar. Cada
 * perfil só recebe o que já enxerga, e a exportação fica na auditoria antes de o arquivo sair.
 */
export async function exportarContas(request: Request, tela: PedidoDeContas["tela"]): Promise<Response> {
  const ctx = await getContextOrNull();
  if (!ctx) return respostaErro(401, "Faça login para exportar.");
  if (!can(ctx, "exportar", "relatorio")) return respostaErro(403, "Você não tem permissão para exportar.");

  // Fornecedor e "Referente a" repetem o parâmetro: ficar só com o último perderia os outros nomes.
  const params = umValorPorParam(paramsDaUrl(request.url), COLUNAS_COM_NOMES);
  const formato = formatoSchema.safeParse(params.formato);
  if (!formato.success) return respostaErro(400, "Informe o formato: xlsx ou pdf.");

  try {
    const geradoEm = new Date();
    const hoje = hojeEmSaoPaulo(geradoEm);
    const pedido: PedidoDeContas = tela === "a_pagar" ? { tela, filtros: filtrosAPagarSchema.parse(params) } : { tela, filtros: resolverPagas(params, hoje) };
    const limite = LIMITES_CONTAS[formato.data];
    const r = await montarRelatorioDeContas(ctx, pedido, hoje, limite);
    if (!r.ok) {
      const dica = formato.data === "pdf" && r.total <= LIMITES_CONTAS.xlsx ? "Exporte em Excel ou refine os filtros." : "Refine os filtros (obra, prazo ou mês).";
      return respostaErro(413, `São ${r.total.toLocaleString("pt-BR")} contas: o limite deste formato é ${limite.toLocaleString("pt-BR")}. ${dica}`);
    }

    const { relatorio } = r;
    const meta = { titulo: relatorio.titulo, geradoEm, usuario: ctx.nome, filtros: relatorio.filtros };
    const arquivo = formato.data === "pdf" ? await gerarContasPdf(relatorio, meta) : await gerarContasXlsx(relatorio, meta);

    const obra = relatorio.opcoes.obras.find((o) => o.id === pedido.filtros.obra);
    await registrarExportacao(ctx, {
      empresaId: obra?.empresaId ?? empresaDaAuditoria(relatorio.opcoes.empresas, pedido.filtros.empresa),
      entidade: tela === "a_pagar" ? "contas_a_pagar" : "contas_pagas",
      entidadeId: obra?.id,
      resumo: `${relatorio.titulo} em ${formato.data.toUpperCase()}: ${relatorio.filtroDaLista}${obra ? `, ${obra.codigo}` : ""} (${relatorio.contas.length} conta(s))`,
      depois: { formato: formato.data, linhas: relatorio.contas.length, filtros: { ...pedido.filtros, pagina: undefined } },
    });

    return respostaArquivo(arquivo, nomeDeArquivo([relatorio.titulo, obra?.codigo ?? "", dataParaArquivo(geradoEm)], formato.data), formato.data);
  } catch (erro) {
    console.error(`[exportacao] ${tela}:`, erro instanceof Error ? erro.message : erro);
    return respostaErro(500, "Não foi possível gerar o relatório. Tente novamente.");
  }
}
