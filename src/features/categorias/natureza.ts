import type { CategoriaGrupo, CustoNatureza } from "@/lib/domain";

/**
 * Sugestão de natureza pelo NOME, para o que chega do ERP ou das categorias padrão. É só o ponto de
 * partida: o administrador muda em Categorias e nas Etapas da obra, e a sincronização não mexe mais.
 */
const semAcento = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

const INDIRETO = /\bindiret|^administracao$|administracao (local|da obra|de obra)|\bcanteiro|mobilizacao|equipe (tecnica|de apoio)|engenharia e apoio|vigilancia|seguranca do trabalho|almoxarifado|gerenciamento/;
const DESPESA = /\bdespesa|administrativ|administracao central|\bimpostos?\b|tribut|\btaxas?\b|\bseguros?\b|juridic|contabil|comercializacao|corretagem|publicidade|marketing|\bjuros\b|\btarifas?\b|legalizacao|cartor/;

/** null quando o nome não diz nada (então é custo direto, ou o que o grupo indicar). */
export function naturezaPorNome(nome: string): CustoNatureza | null {
  const t = semAcento(nome).trim();
  if (INDIRETO.test(t)) return "indireto";
  if (DESPESA.test(t)) return "despesa";
  return null;
}

export function naturezaDaCategoria(nome: string, grupo: CategoriaGrupo): CustoNatureza {
  if (grupo === "receita") return "direto";
  return naturezaPorNome(nome) ?? (grupo === "mao_obra_indireta" ? "indireto" : "direto");
}
