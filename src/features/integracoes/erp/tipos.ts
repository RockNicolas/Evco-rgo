import type { CategoriaGrupo, Erp, LancamentoSituacao, LancamentoTipo } from "@/lib/domain";

/**
 * Contrato comum dos adaptadores de ERP. Cada adaptador converte o que o ERP devolve para estes
 * tipos internos; o resto do sistema (sincronização, gravação, dashboards) não conhece o ERP.
 * Todo valor monetário é inteiro em CENTAVOS e toda data é "YYYY-MM-DD".
 */

export type ObraErp = {
  /** Identificador da obra/centro de custo no ERP (texto). */
  idOrigem: string;
  nome: string;
  /** Rótulo do tipo no ERP (ex.: "Obra e centro de custo"). */
  tipo: string;
  empresaOrigem: string | null;
};

/**
 * Documento de origem de um lançamento. O número da parcela se repete a cada título, então só os dois
 * juntos identificam o documento. Serve para varrer linhas que deixaram de existir no ERP.
 */
export type DocumentoErp = { titulo: string; parcela: string };

export const chaveDocumento = (d: DocumentoErp): string => `${d.titulo}/${d.parcela}`;

/** Fatia de uma parcela apropriada a uma unidade construtiva e a um item do orçamento. */
export type ApropriacaoErp = {
  /** Obra (empreendimento) do ERP dona do orçamento. */
  obraOrigemId: string;
  /** Vazio = o ERP não informou. */
  unidadeCodigo: string;
  unidadeNome: string | null;
  /** Item do orçamento, como veio do ERP. Vazio = não informado. */
  itemCodigo: string;
  itemNome: string | null;
  /** Percentual (0–100) sobre a parcela inteira. */
  percentual: number;
};

export type LancamentoErp = DocumentoErp & {
  /** Único dentro da integração; estável entre sincronizações (idempotência). */
  idOrigem: string;
  obraOrigemId: string;
  tipo: LancamentoTipo;
  situacao: LancamentoSituacao;
  isPrevisao: boolean;
  valorCentavos: number;
  dataCompetencia: string;
  dataVencimento: string | null;
  dataLiquidacao: string | null;
  contraparte: string | null;
  documento: string | null;
  descricao: string | null;
  /** Nome do tipo da baixa (Pagamento, Adiantamento...); nulo no saldo em aberto. */
  tipoBaixa: string | null;
  /** false = quitado sem dinheiro (abatimento de adiantamento já recebido). */
  movimentaCaixa: boolean;
  /** Plano financeiro do ERP; vira categoria do EVCO. */
  categoria: { codigo: string; nome: string };
  /** Texto auxiliar para reconhecer aporte/adiantamento/devolução a sócios. */
  pistaClasse: string;
  /** Rateio da parcela no orçamento das obras. Vazio = lançada direto no financeiro ("distorção"). */
  apropriacoes: ApropriacaoErp[];
};

/**
 * Baixa que NÃO é pagamento (cancelamento, substituição...): fica fora do pago, aparece no diário e é
 * guardada à parte, para explicar a diferença entre o baixado no ERP e o que saiu do caixa.
 */
export type BaixaFora = {
  tipo: string;
  /** false = tipo que o EVCO não conhece: o administrador precisa dizer se é pagamento. */
  conhecida: boolean;
  /** Distingue as baixas da mesma parcela; estável entre leituras. */
  chave: string;
  data: string | null;
  valorCentavos: number;
  /** Quanto cabe a cada obra do ERP. Vazio = parcela sem centro de custo. */
  partes: { obraOrigemId: string; valorCentavos: number }[];
};

export type OrcamentoErp = {
  idOrigem: string;
  obraOrigemId: string;
  versao: number;
  etapa: { codigo: string; nome: string | null } | null;
  grupo: CategoriaGrupo;
  valorCentavos: number;
  descricao: string | null;
};

/** Item do orçamento, por unidade construtiva (linha da planilha orçamentária do ERP). */
export type ItemOrcamentoErp = {
  idOrigem: string;
  obraOrigemId: string;
  versao: number;
  unidadeCodigo: string;
  unidadeNome: string | null;
  /** Identificador do item no ERP. */
  itemOrigem: string | null;
  /** Posição na EDT, ex.: "01.02.003". */
  codigo: string;
  descricao: string | null;
  /** Etapa ou subetapa: só dá nome à estrutura, o valor não entra em somas. */
  agrupador: boolean;
  unidadeMedida: string | null;
  quantidade: number | null;
  valorCentavos: number;
  planejadoBps: number | null;
  medidoBps: number | null;
};

/**
 * Avanço físico acumulado de uma obra do ERP no fim de um mês, em VALOR (centavos do orçamento). Em
 * valor, dá para somar as obras do ERP que formam a mesma obra no EVCO antes de virar percentual.
 */
export type AvancoErp = {
  obraOrigemId: string;
  /** Primeiro dia do mês. */
  competencia: string;
  orcadoCentavos: number;
  planejadoCentavos: number;
  realizadoCentavos: number;
};

export type PlanejamentoErp = {
  orcamento: OrcamentoErp[];
  itens: ItemOrcamentoErp[];
  avanco: AvancoErp[];
};

/** Período inclusivo, em datas ISO. */
export type Janela = { inicio: string; fim: string };

export type CriterioPeriodo = "competencia" | "vencimento" | "pagamento";

/** Uma consulta de parcelas: por período (em uma das três datas) ou por número de título. */
export type ConsultaLancamentos = { criterio: CriterioPeriodo; periodo: Janela } | { criterio: "titulo"; titulos: string[] };

/** Uma parcela do ERP já convertida. Sem itens = existe, mas não gera lançamento (ex.: cancelada). */
export type ParcelaErp = {
  documento: DocumentoErp;
  contraparte: string | null;
  numeroDocumento: string | null;
  itens: LancamentoErp[];
  /** Problemas de dados desta parcela, para o diário. */
  avisos: string[];
  baixasFora: BaixaFora[];
  /** Baixas sem o nome do tipo: contam como pagamento. */
  baixasSemTipo: number;
};

export type LoteLancamentos = {
  parcelas: ParcelaErp[];
  /** Um aviso por parcela que não deu para ler (dados inesperados). */
  descartadas: string[];
};

export type ResultadoConexao = { ok: true; detalhe: string } | { ok: false; erro: string };

export interface ErpAdapter {
  readonly erp: Erp;
  testarConexao(): Promise<ResultadoConexao>;
  listarObras(): Promise<ObraErp[]>;
  /**
   * Contas a pagar e pagas (custo) ou a receber e recebidas (receita), uma consulta por vez. Por
   * competência, vencimento ou título a parcela vem inteira; por pagamento, o ERP pode trazer só as
   * baixas do período.
   */
  lerLancamentos(tipo: LancamentoTipo, consulta: ConsultaLancamentos): Promise<LoteLancamentos>;
  /**
   * Orçamento vigente da obra (resumo e itens) e avanço físico acumulado no fim de cada mês pedido.
   * Tudo junto porque, no Sienge, uma consulta só traz as duas coisas.
   */
  lerPlanejamento(obraOrigemId: string, meses: string[]): Promise<PlanejamentoErp>;
  /** Registra no ERP o endereço que receberá os eventos (webhook). Opcional. */
  registrarWebhook?(entrada: { url: string; token: string; eventos: string[] }): Promise<{ id: string }>;
}

/** O ERP existe no cadastro, mas o adaptador ainda não foi implementado. */
export class ErpNaoImplementado extends Error {
  constructor(erp: string, operacao: string) {
    super(`A integração com ${erp} ainda não implementa "${operacao}". Aguardando a documentação da API.`);
    this.name = "ErpNaoImplementado";
  }
}

/** Configuração inválida da integração (endereço, credenciais ausentes...). */
export class ErroConfiguracaoErp extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = "ErroConfiguracaoErp";
  }
}
