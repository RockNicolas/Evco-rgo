import type { CategoriaGrupo } from "@/lib/domain";
import { ratear } from "@/lib/rateio";
import type { ApropriacaoErp, AvancoErp, BaixaFora, DocumentoErp, ItemOrcamentoErp, LancamentoErp, OrcamentoErp, ParcelaErp } from "../erp/tipos";
import { destinoDaBaixa } from "./baixas";
import type { ItemOrcamento, ParcelaPagar, ParcelaReceber } from "./schemas";

/**
 * Conversão (pura) do formato do Sienge para os tipos internos. Sem rede e sem banco: tudo aqui é
 * testável com payloads de exemplo.
 */
export type OpcoesMapeamento = {
  /** Qual valor da baixa conta como "realizado": líquido (desembolsado) ou bruto. */
  valorPagamento: "liquido" | "bruto";
  /** Tipos de baixa que o administrador mandou contar como pagamento, além dos conhecidos. */
  tiposBaixaPagos?: readonly string[];
};

export const OPCOES_PADRAO: OpcoesMapeamento = { valorPagamento: "liquido" };

/** Reais (double do JSON) → centavos inteiros. */
export function paraCentavos(valor: number | null | undefined): number {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return 0;
  return Math.round(valor * 100);
}

export const texto = (v: string | null | undefined) => (v && v.trim() !== "" ? v.trim() : null);
export const dataISO = (v: string | null | undefined) => (v ? v.slice(0, 10) : null);

type Apropriacao = {
  costCenterId?: number | null;
  financialCategoryId?: string | null;
  financialCategoryName?: string | null;
  financialCategoryRate?: number | null;
};

type Alocacao = { obraOrigemId: string; categoriaCodigo: string; categoriaNome: string; peso: number };

const SEM_CATEGORIA = { codigo: "SEM-PLANO", nome: "Sem plano financeiro" };

/** Agrupa as apropriações por (centro de custo, plano financeiro), somando percentuais repetidos. */
function alocacoesDe(apropriacoes: Apropriacao[] | null | undefined): Alocacao[] {
  const grupos = new Map<string, Alocacao>();
  for (const a of apropriacoes ?? []) {
    if (a.costCenterId === null || a.costCenterId === undefined) continue;
    const codigo = texto(a.financialCategoryId) ?? SEM_CATEGORIA.codigo;
    const chave = `${a.costCenterId}|${codigo}`;
    const atual = grupos.get(chave);
    const peso = a.financialCategoryRate ?? 0;
    if (atual) atual.peso += peso;
    else
      grupos.set(chave, {
        obraOrigemId: String(a.costCenterId),
        categoriaCodigo: codigo,
        categoriaNome: texto(a.financialCategoryName) ?? (codigo === SEM_CATEGORIA.codigo ? SEM_CATEGORIA.nome : codigo),
        peso,
      });
  }
  return [...grupos.values()];
}

/** Divide um valor entre as obras do ERP, na proporção dos centros de custo. */
function partesPorObra(valorCentavos: number, alocacoes: Alocacao[]): BaixaFora["partes"] {
  const porObra = new Map<string, number>();
  const valores = ratear(valorCentavos, alocacoes.map((a) => a.peso));
  alocacoes.forEach((a, i) => porObra.set(a.obraOrigemId, (porObra.get(a.obraOrigemId) ?? 0) + valores[i]!));
  return [...porObra.entries()].flatMap(([obraOrigemId, valor]) => (valor === 0 ? [] : [{ obraOrigemId, valorCentavos: valor }]));
}

type ApropriacaoSienge = NonNullable<ParcelaPagar["buildingsCosts"]>[number];

export const codigoTexto = (v: string | number | null | undefined) => (v === null || v === undefined ? "" : String(v).trim());

/** O Sienge numera as unidades construtivas dentro de cada obra: o código da obra vai junto. */
export const codigoDaUnidade = (obra: string | number, unidade: string | number | null | undefined) => (codigoTexto(unidade) === "" ? "" : `${obra}/${codigoTexto(unidade)}`);

/** Rateio da parcela no orçamento, somando fatias repetidas da mesma obra, unidade e item. */
function apropriacoesDe(fatias: ApropriacaoSienge[] | null | undefined): ApropriacaoErp[] {
  const grupos = new Map<string, ApropriacaoErp>();
  for (const f of fatias ?? []) {
    if (f.buildingId === null || f.buildingId === undefined) continue;
    const unidadeCodigo = codigoDaUnidade(f.buildingId, f.buildingUnitId);
    const itemCodigo = codigoTexto(f.costEstimationSheetId);
    const chave = `${f.buildingId}|${unidadeCodigo}|${itemCodigo}`;
    const atual = grupos.get(chave);
    if (atual) atual.percentual += f.rate ?? 0;
    else
      grupos.set(chave, {
        obraOrigemId: String(f.buildingId),
        unidadeCodigo,
        unidadeNome: texto(f.buildingUnitName),
        itemCodigo,
        itemNome: texto(f.costEstimationSheetName),
        percentual: f.rate ?? 0,
      });
  }
  return [...grupos.values()];
}

type Fluxo = {
  /** Parte da chave que distingue as baixas da mesma parcela (e o saldo). */
  chave: string;
  valorCentavos: number;
  situacao: "realizado" | "a_realizar";
  liquidacao: string | null;
  tipoBaixa: string | null;
  movimentaCaixa: boolean;
  rotulo: string;
  pista: string;
};

type Baixa = NonNullable<ParcelaPagar["payments"]>[number];

/** Separa as baixas de uma parcela: o que é dinheiro vira fluxo; o que não é, só vai para o diário. */
function fluxosDasBaixas(baixas: Baixa[] | null | undefined, tipo: "custo" | "receita", opcoes: OpcoesMapeamento) {
  const fluxos: Fluxo[] = [];
  const fora: Omit<BaixaFora, "partes">[] = [];
  let semTipo = 0;
  const usadas = new Map<string, number>();

  (baixas ?? []).forEach((b, i) => {
    const nome = texto(b.operationTypeName);
    const valorCentavos = paraCentavos(opcoes.valorPagamento === "bruto" ? b.grossAmount : b.netAmount);
    const { destino, conhecida } = destinoDaBaixa(nome, tipo, opcoes.tiposBaixaPagos);

    // Número da baixa na parcela ou, sem ele, a data (a posição na lista não serve: a leitura por data de
    // pagamento pode trazer só parte das baixas). Repetido, desempata para uma linha não engolir a outra.
    const data = dataISO(b.paymentDate) ?? dataISO(b.calculationDate);
    const base = `${tipo === "custo" ? "p" : "r"}${b.sequencialNumber ?? `-${data ?? i + 1}`}`;
    const vez = (usadas.get(base) ?? 0) + 1;
    usadas.set(base, vez);
    const chave = vez === 1 ? base : `${base}.${vez}`;
    if (destino === "fora") {
      if (valorCentavos !== 0) fora.push({ tipo: nome!, conhecida, chave, data, valorCentavos });
      return;
    }
    if (nome === null) semTipo++;
    fluxos.push({
      chave,
      valorCentavos,
      situacao: "realizado",
      liquidacao: data,
      tipoBaixa: nome,
      movimentaCaixa: destino === "pago",
      rotulo: (nome ?? (tipo === "custo" ? "pagamento" : "recebimento")).toLowerCase(),
      // No abatimento o que importa é a receita: a palavra "adiantamento" tiraria o valor da margem.
      pista: destino === "sem_caixa" ? "" : (nome ?? ""),
    });
  });
  return { fluxos, fora, semTipo };
}

type EntradaParcela = {
  tipo: "custo" | "receita";
  documento: DocumentoErp;
  contraparte: string | null;
  credorOrigem: string | null;
  moduloOrigem: string | null;
  numeroDocumento: string | null;
  competencia: string | null;
  vencimento: string | null;
  saldoCentavos: number;
  isPrevisao: boolean;
  alocacoes: Alocacao[];
  apropriacoes: ApropriacaoErp[];
  baixas: ReturnType<typeof fluxosDasBaixas>;
};

function montarLancamentos(e: EntradaParcela): ParcelaErp {
  const { titulo, parcela } = e.documento;
  const rotulo = `Título ${titulo}, parcela ${parcela}`;
  const conta = e.tipo === "custo" ? "Conta a pagar" : "Conta a receber";
  const base = {
    documento: e.documento,
    contraparte: e.contraparte,
    credorOrigem: e.credorOrigem,
    numeroDocumento: e.numeroDocumento,
    baixasFora: e.baixas.fora.map((b) => ({ ...b, partes: partesPorObra(b.valorCentavos, e.alocacoes) })),
    baixasSemTipo: e.baixas.semTipo,
  };

  if (!e.competencia) return { ...base, itens: [], avisos: [`${conta} ignorada (${rotulo}): sem data de competência/emissão/vencimento.`] };
  if (e.alocacoes.length === 0) return { ...base, itens: [], avisos: [`${conta} ignorada (${rotulo}): sem apropriação a centro de custo/obra.`] };

  const fluxos = [...e.baixas.fluxos];
  if (e.saldoCentavos > 0) {
    fluxos.push({
      chave: "saldo",
      valorCentavos: e.saldoCentavos,
      situacao: "a_realizar",
      liquidacao: null,
      tipoBaixa: null,
      movimentaCaixa: true,
      rotulo: e.tipo === "custo" ? "saldo a pagar" : "saldo a receber",
      pista: "",
    });
  }

  const prefixo = e.tipo === "custo" ? "out" : "inc";
  const itens: LancamentoErp[] = [];
  for (const fluxo of fluxos) {
    if (fluxo.valorCentavos === 0) continue;
    const partes = ratear(fluxo.valorCentavos, e.alocacoes.map((a) => a.peso));
    e.alocacoes.forEach((a, i) => {
      const valor = partes[i]!;
      if (valor === 0) return;
      itens.push({
        idOrigem: `${prefixo}:${titulo}/${parcela}:${fluxo.chave}:${a.obraOrigemId}:${a.categoriaCodigo}`,
        titulo,
        parcela,
        obraOrigemId: a.obraOrigemId,
        tipo: e.tipo,
        situacao: fluxo.situacao,
        isPrevisao: fluxo.situacao === "a_realizar" && e.isPrevisao,
        valorCentavos: valor,
        dataCompetencia: e.competencia!,
        dataVencimento: e.vencimento,
        dataLiquidacao: fluxo.liquidacao,
        contraparte: e.contraparte,
        credorOrigem: e.credorOrigem,
        moduloOrigem: e.moduloOrigem,
        documento: e.numeroDocumento,
        descricao: `${rotulo}: ${fluxo.rotulo}`,
        tipoBaixa: fluxo.tipoBaixa,
        movimentaCaixa: fluxo.movimentaCaixa,
        categoria: { codigo: a.categoriaCodigo, nome: a.categoriaNome },
        pistaClasse: `${a.categoriaNome} ${fluxo.pista}`.trim(),
        apropriacoes: e.apropriacoes,
      });
    });
  }
  return { ...base, itens, avisos: [] };
}

const NAO = new Set(["N", "NAO", "NÃO", "NO", "FALSE", "0"]);

/** "Documento de previsão": vem "S"/"N" ou, no contas a pagar, pode vir o próprio documento. */
const ehPrevisao = (v: string | null | undefined) => {
  const t = texto(v)?.toUpperCase();
  return t !== undefined && !NAO.has(t);
};

const documentoDe = (id: string | null | undefined, numero: string | null | undefined) =>
  [texto(id), texto(numero)].filter(Boolean).join(" ") || null;

/**
 * Parcela do contas a pagar → lançamentos de custo:
 *  - cada PAGAMENTO vira um lançamento REALIZADO (valor líquido ou bruto, conforme a opção);
 *    cancelamento, substituição e outras baixas sem dinheiro não entram;
 *  - o saldo em aberto vira um lançamento A REALIZAR, com o vencimento da parcela;
 *  - cada um é rateado entre centros de custo/planos financeiros pelos percentuais da apropriação
 *    (sem perder centavo);
 *  - título com documento de previsão marca o saldo como previsão;
 *  - o rateio no orçamento (unidade construtiva, item, percentual) segue junto, em `apropriacoes`.
 */
export function parcelaPagarParaLancamentos(p: ParcelaPagar, opcoes: OpcoesMapeamento = OPCOES_PADRAO): ParcelaErp {
  return montarLancamentos({
    tipo: "custo",
    documento: { titulo: String(p.billId), parcela: String(p.installmentId) },
    contraparte: texto(p.creditorName),
    credorOrigem: codigoTexto(p.creditorId) || null,
    moduloOrigem: texto(p.originId)?.toUpperCase() ?? null,
    numeroDocumento: documentoDe(p.documentIdentificationId, p.documentNumber),
    competencia: dataISO(p.billDate) ?? dataISO(p.issueDate) ?? dataISO(p.dueDate),
    vencimento: dataISO(p.dueDate),
    saldoCentavos: paraCentavos(p.balanceAmount),
    isPrevisao: ehPrevisao(p.forecastDocument),
    alocacoes: alocacoesDe(p.paymentsCategories),
    apropriacoes: apropriacoesDe(p.buildingsCosts),
    baixas: fluxosDasBaixas(p.payments, "custo", opcoes),
  });
}

/** Parcela do contas a receber → lançamentos de receita (recebimentos + saldo a receber). */
export function parcelaReceberParaLancamentos(p: ParcelaReceber, opcoes: OpcoesMapeamento = OPCOES_PADRAO): ParcelaErp {
  return montarLancamentos({
    tipo: "receita",
    documento: { titulo: String(p.billId), parcela: String(p.installmentId) },
    contraparte: texto(p.clientName),
    // Fornecedor e módulo só interessam no custo, para casar com pedidos e contratos.
    credorOrigem: null,
    moduloOrigem: null,
    numeroDocumento: documentoDe(p.documentIdentificationId, p.documentNumber),
    competencia: dataISO(p.billDate) ?? dataISO(p.issueDate) ?? dataISO(p.dueDate),
    vencimento: dataISO(p.dueDate),
    saldoCentavos: paraCentavos(p.balanceAmount),
    isPrevisao: ehPrevisao(p.documentForecast),
    alocacoes: alocacoesDe(p.receiptsCategories),
    // O contas a receber do Sienge não traz apropriação a orçamento de obra.
    apropriacoes: [],
    baixas: fluxosDasBaixas(p.receipts, "receita", opcoes),
  });
}

// ---------- Orçamento ----------

const GRUPO_POR_TIPO_DE_INSUMO: Record<string, CategoriaGrupo> = {
  MATERIAL: "material",
  MAINTENANCE_MATERIAL: "material",
  FUELS_AND_LUBRICANTS: "material",
  EQUIPMENT: "maquinas_equipamentos",
  LABOR: "mao_obra_direta",
  TRANSPORT_ITEM: "servicos",
  INCREMENTAL_COST_ITEM: "outros",
  OFFICE_SUPPLY: "outros",
  OTHER: "outros",
};

export const grupoDoInsumo = (categoria: string | null | undefined): CategoriaGrupo =>
  GRUPO_POR_TIPO_DE_INSUMO[(categoria ?? "").toUpperCase()] ?? "outros";

const primeiroNivel = (wbs: string | null | undefined) => (wbs ?? "").split(".")[0]!.trim();

/** Itens da versão mais recente do orçamento de cada obra. */
function versaoVigente(itens: ItemOrcamento[]): ItemOrcamento[] {
  const maxPorObra = new Map<number, number>();
  for (const i of itens) maxPorObra.set(i.buildingId, Math.max(maxPorObra.get(i.buildingId) ?? 0, i.versionNumber ?? 0));
  return itens.filter((i) => (i.versionNumber ?? 0) === maxPorObra.get(i.buildingId));
}

/**
 * Itens do orçamento do Sienge → linhas do orçamento do EVCO: soma o valor dos itens-folha por
 * (etapa de primeiro nível da EDT × grupo de custo, conforme o tipo de insumo). Os agrupadores
 * (sem workItemId) só dão nome às etapas, para não contar duas vezes.
 */
export function orcamentoDosItens(itens: ItemOrcamento[]): OrcamentoErp[] {
  const resultado = new Map<string, OrcamentoErp>();
  const vigentes = versaoVigente(itens.filter((i) => !i["api-error"]));

  const nomesEtapa = new Map<string, string>();
  for (const i of vigentes) {
    const wbs = texto(i.wbsCode);
    if (i.workItemId === null || i.workItemId === undefined) {
      if (wbs && !wbs.includes(".")) nomesEtapa.set(`${i.buildingId}|${wbs}`, texto(i.description) ?? wbs);
    }
  }

  for (const i of vigentes) {
    if (i.workItemId === null || i.workItemId === undefined) continue; // agrupador
    const etapa = primeiroNivel(i.wbsCode);
    // O total do item manda; os preços por tipo de insumo só dizem como dividi-lo (somados, podem diferir em centavos).
    const porTipo = (i.pricesByCategory ?? []).filter((p) => paraCentavos(p.totalPrice) > 0);
    const total = Math.max(0, paraCentavos(i.totalPrice));
    const valores = ratear(total, porTipo.map((p) => paraCentavos(p.totalPrice)));
    const partes = porTipo.length > 0 ? porTipo.map((p, n) => ({ grupo: grupoDoInsumo(p.category), centavos: valores[n]! })) : [{ grupo: "outros" as CategoriaGrupo, centavos: total }];

    for (const parte of partes) {
      if (parte.centavos === 0) continue;
      const versao = i.versionNumber ?? 1;
      const idOrigem = `bud:${i.buildingId}:v${versao}:${etapa || "-"}:${parte.grupo}`;
      const atual = resultado.get(idOrigem);
      if (atual) atual.valorCentavos += parte.centavos;
      else
        resultado.set(idOrigem, {
          idOrigem,
          obraOrigemId: String(i.buildingId),
          versao,
          etapa: etapa ? { codigo: etapa, nome: nomesEtapa.get(`${i.buildingId}|${etapa}`) ?? null } : null,
          grupo: parte.grupo,
          valorCentavos: parte.centavos,
          descricao: etapa ? (nomesEtapa.get(`${i.buildingId}|${etapa}`) ?? null) : null,
        });
    }
  }
  return [...resultado.values()].sort((a, b) => a.idOrigem.localeCompare(b.idOrigem));
}

/** Itens da planilha orçamentária vigente, com unidade construtiva, posição na EDT e % de execução. */
export function itensDoOrcamento(itens: ItemOrcamento[], escala: EscalaPercentual = "0-100"): ItemOrcamentoErp[] {
  const resultado = new Map<string, ItemOrcamentoErp>();
  for (const i of versaoVigente(itens.filter((i) => !i["api-error"]))) {
    const codigo = texto(i.wbsCode);
    if (!codigo) continue; // sem posição na EDT não dá para comparar nem ordenar
    const versao = i.versionNumber ?? 1;
    const unidadeCodigo = codigoDaUnidade(i.buildingId, i.buildingUnitId);
    const itemOrigem = codigoTexto(i.id) || null;
    const agrupador = i.workItemId === null || i.workItemId === undefined;
    const idOrigem = `item:${i.buildingId}:v${versao}:${codigoTexto(i.buildingUnitId) || "-"}:${itemOrigem ?? codigo}`;
    resultado.set(idOrigem, {
      idOrigem,
      obraOrigemId: String(i.buildingId),
      versao,
      unidadeCodigo,
      unidadeNome: texto(i.buildingUnitName),
      itemOrigem,
      codigo,
      descricao: texto(i.description),
      agrupador,
      unidadeMedida: texto(i.unitOfMeasure),
      quantidade: i.quantity ?? null,
      valorCentavos: Math.max(0, paraCentavos(i.totalPrice)),
      planejadoBps: agrupador ? null : bpsDoItem(i.scheduledPercentComplete, escala),
      medidoBps: agrupador ? null : bpsDoItem(i.percentComplete, escala),
    });
  }
  return [...resultado.values()].sort((a, b) => a.idOrigem.localeCompare(b.idOrigem));
}

// ---------- Avanço físico ----------

export type EscalaPercentual = "0-100" | "0-1";

const fracao = (v: number | null | undefined, escala: EscalaPercentual) => Math.min(1, Math.max(0, (v ?? 0) / (escala === "0-100" ? 100 : 1)));
const bpsDoItem = (v: number | null | undefined, escala: EscalaPercentual) => (v === null || v === undefined ? null : Math.round(fracao(v, escala) * 10_000));

/**
 * Avanço da obra numa data, em VALOR: soma, nos itens-folha, valor orçado × % planejado e × % medido.
 * Item sem ligação com o planejamento conta como 0%. Nulo se não houver orçamento.
 */
export function avancoDaObra(
  itens: ItemOrcamento[],
  escala: EscalaPercentual = "0-100",
): Pick<AvancoErp, "orcadoCentavos" | "planejadoCentavos" | "realizadoCentavos"> | null {
  const folhas = versaoVigente(itens.filter((i) => !i["api-error"])).filter((i) => i.workItemId !== null && i.workItemId !== undefined);
  const valor = (i: ItemOrcamento) => Math.max(0, paraCentavos(i.totalPrice));
  const orcadoCentavos = folhas.reduce((s, i) => s + valor(i), 0);
  if (orcadoCentavos <= 0) return null;
  return {
    orcadoCentavos,
    planejadoCentavos: Math.round(folhas.reduce((s, i) => s + valor(i) * fracao(i.scheduledPercentComplete, escala), 0)),
    realizadoCentavos: Math.round(folhas.reduce((s, i) => s + valor(i) * fracao(i.percentComplete, escala), 0)),
  };
}
