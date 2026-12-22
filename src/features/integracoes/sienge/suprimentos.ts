import type { CompraSituacao } from "@/lib/domain";
import { formatBRL } from "@/lib/money";
import { ratear } from "@/lib/rateio";
import type { CompromissoErp, DetalheCompromissoErp, FatiaCompromisso, MedicaoErp, SolicitacaoErp } from "../erp/tipos";
import { codigoDaUnidade, codigoTexto, dataISO, paraCentavos, texto } from "./mappers";
import type { Aditivo, ApropriacaoPedido, Contrato, EntregaPedido, ItemContrato, ItemMedicao, ItemPedido, ItemSolicitacao, Medicao, Pedido } from "./schemas";

/**
 * Pedidos, contratos e medições do Sienge → compromissos do EVCO (puro). O que interessa é o SALDO: o que falta
 * entregar ou medir, mais o que foi medido e ainda não virou título.
 */

/** Identifica um contrato no Sienge: o documento e o número, ex.: "CT/123A". */
export const chaveContrato = (documento: string, numero: string | number) => `${documento.trim()}/${String(numero).trim()}`;
/** O inverso: o número pode ter barra ("12/2025"), o documento não. */
export const partesDaChave = (chave: string) => ({ documentId: chave.slice(0, chave.indexOf("/")), contractNumber: chave.slice(chave.indexOf("/") + 1) });

const situacaoDe = (reprovado: boolean, emInclusao: boolean, autorizado: boolean): CompraSituacao =>
  reprovado ? "reprovado" : emInclusao ? "em_inclusao" : autorizado ? "autorizado" : "a_autorizar";

/** Junta as fatias da mesma unidade e item e tira as zeradas. */
function juntar(fatias: FatiaCompromisso[]): FatiaCompromisso[] {
  const unicas = new Map<string, FatiaCompromisso>();
  for (const f of fatias) {
    const chave = `${f.unidadeCodigo}|${f.itemCodigo}`;
    const atual = unicas.get(chave);
    unicas.set(chave, atual ? { ...atual, unidadeNome: atual.unidadeNome ?? f.unidadeNome, saldoCentavos: atual.saldoCentavos + f.saldoCentavos } : f);
  }
  return [...unicas.values()].filter((f) => f.saldoCentavos !== 0);
}

const somaDe = (fatias: FatiaCompromisso[]) => fatias.reduce((s, f) => s + f.saldoCentavos, 0);

// ---------- Pedido de compra ----------

export function pedidoParaCompromisso(p: Pedido, obraOrigemId: string): CompromissoErp {
  const numero = codigoTexto(p.formattedPurchaseOrderId) || String(p.id);
  const totalCentavos = Math.max(0, paraCentavos(p.totalAmount));
  return {
    tipo: "pedido",
    idOrigem: `ped:${p.id}`,
    obraOrigemId,
    numero: /^\d+$/.test(numero) ? `PC ${numero}` : numero,
    fornecedorOrigem: codigoTexto(p.supplierId) || null,
    fornecedor: null,
    descricao: null,
    data: dataISO(p.date),
    prazo: null,
    situacao: situacaoDe(p.disapproved === true, (p.consistent ?? "CONSISTENT") !== "CONSISTENT", p.authorized === true),
    atrasado: p.deliveryLate === true,
    totalCentavos,
    obrasAtendidas: 1,
    intacto: p.status === "PENDING",
    aberto: true,
    tituloPrevisao: p.forecastBillId ? String(p.forecastBillId) : null,
    contrato: texto(p.directBillingDocumentId) && codigoTexto(p.directBillingContractNumber) ? chaveContrato(p.directBillingDocumentId!, p.directBillingContractNumber!) : null,
    aditivos: 0,
    aditivosCentavos: 0,
    medicoes: [],
    assinatura: [p.status, totalCentavos, p.modifiedAt ?? ""].join("|"),
  };
}

export type ItemDoPedido = { item: ItemPedido; entregas: EntregaPedido[]; apropriacoes: ApropriacaoPedido[] };

/**
 * Parte de um item que ainda vai chegar, de 0 a 1. O que não foi programado também falta entregar. Saldo
 * cancelado vem com `openQuantity` zero e não conta. Nulo = o Sienge não diz.
 */
function faltaEntregar(item: ItemPedido, entregas: EntregaPedido[], intacto: boolean): number | null {
  if (entregas.length === 0) return intacto ? 1 : null;
  const programado = entregas.reduce((s, e) => s + (e.sheduledQuantity ?? 0), 0);
  const aberto = entregas.reduce((s, e) => s + Math.max(0, e.openQuantity ?? 0), 0);
  const quantidade = Math.max(item.quantity ?? 0, programado);
  if (quantidade <= 0) return intacto ? 1 : null;
  return Math.min(1, (aberto + quantidade - programado) / quantidade);
}

/** Os materiais do pedido numa linha: os de maior valor primeiro. */
function materiais(itens: { nome: string | null; valor: number }[]): string | null {
  const nomes = [...new Set([...itens].sort((a, b) => b.valor - a.valor).flatMap((i) => (i.nome ? [i.nome] : [])))];
  if (nomes.length === 0) return null;
  return `${nomes.slice(0, 2).join(", ")}${nomes.length > 2 ? ` e mais ${nomes.length - 2}` : ""}`;
}

/**
 * Saldo do pedido: o total (já com frete, descontos e acréscimos) dividido entre os itens, e de cada item a
 * parte que falta entregar, no rateio de unidade e item do orçamento dele.
 */
export function detalheDoPedido(c: CompromissoErp, itens: ItemDoPedido[]): DetalheCompromissoErp {
  const pesos = itens.map(({ item }) => Math.max(0, (item.quantity ?? 0) * (item.netPrice ?? item.unitPrice ?? 0)));
  const valores = ratear(c.totalCentavos, pesos);
  const fatias: FatiaCompromisso[] = [];
  let semEntrega = 0;

  itens.forEach(({ item, entregas, apropriacoes }, i) => {
    const falta = faltaEntregar(item, entregas, c.intacto);
    if (falta === null) semEntrega++;
    const saldo = Math.round(valores[i]! * (falta ?? 1));
    const partes = apropriacoes.length > 0 ? apropriacoes : [{}];
    ratear(saldo, partes.map((a) => Math.max(0, a.percentage ?? 0))).forEach((valor, k) => {
      const a = partes[k]!;
      fatias.push({ unidadeCodigo: codigoDaUnidade(c.obraOrigemId, a.buildingUnitId), unidadeNome: null, itemCodigo: codigoTexto(a.costEstimationItemReference), saldoCentavos: valor });
    });
  });

  const avisos: string[] = [];
  if (itens.length === 0) fatias.push({ unidadeCodigo: "", unidadeNome: null, itemCodigo: "", saldoCentavos: c.intacto ? c.totalCentavos : 0 });
  if (semEntrega > 0) avisos.push(`Pedido ${c.numero}: ${semEntrega} item(ns) sem programação de entrega no ERP; o valor deles conta por inteiro como a entregar.`);

  const proximas = itens.flatMap(({ entregas }) => entregas.filter((e) => (e.openQuantity ?? 0) > 0).flatMap((e) => dataISO(e.sheduledDate) ?? []));
  const vigentes = juntar(fatias);
  return {
    saldoConhecido: itens.length > 0 || c.intacto,
    valorCentavos: c.totalCentavos,
    saldoCentavos: somaDe(vigentes),
    aLiberarCentavos: 0,
    descricao: materiais(itens.map(({ item }, i) => ({ nome: texto(item.resourceDescription), valor: valores[i]! }))),
    prazo: proximas.sort()[0] ?? null,
    fatias: vigentes,
    avisos,
  };
}

// ---------- Contrato e medição ----------

/**
 * Medição: o valor cheio (mão de obra + material) e a parte dele que ainda não virou título. O Sienge informa o
 * que falta liberar já sem retenções e impostos; como eles também são custo, vale a proporção sobre o valor cheio.
 */
export function medicaoDoSienge(m: Medicao): MedicaoErp {
  const valorCentavos = paraCentavos((m.totalLaborValue ?? 0) + (m.totalMaterialValue ?? 0));
  const finalizada = m.finalized === true;
  const liquido = m.netValue ?? 0;
  const falta = m.valueToRelease === null || m.valueToRelease === undefined || liquido <= 0 ? 1 : Math.min(1, Math.max(0, m.valueToRelease / liquido));
  return {
    numero: m.measurementNumber,
    data: dataISO(m.measurementDate),
    vencimento: dataISO(m.dueDate),
    valorCentavos,
    aLiberarCentavos: finalizada ? 0 : Math.round(valorCentavos * falta),
    situacao: situacaoDe(m.statusApproval === "DISAPPROVED", m.consistent === false, m.authorized === true),
    finalizada,
  };
}

/** Falta medir: só enquanto o contrato segue em andamento. */
const EM_ANDAMENTO = new Set(["PENDING", "PARTIALLY_MEASURED"]);

/**
 * Contrato numa obra. Nulo quando não deve mais nada (medido e liberado, encerrado, rescindido) ou quando a empresa
 * é a CONTRATADA: aí é receita, não custo.
 */
export function contratoParaCompromisso(k: Contrato, obraOrigemId: string, medicoes: MedicaoErp[], aditivos: Aditivo[]): CompromissoErp | null {
  if (k.contractType === "CONTRACTED") return null;
  const aberto = EM_ANDAMENTO.has(k.status ?? "PENDING");
  const aLiberar = medicoes.reduce((s, m) => s + m.aLiberarCentavos, 0);
  if (!aberto && aLiberar <= 0) return null;

  const chave = chaveContrato(k.documentId, k.contractNumber);
  const totalCentavos = Math.max(0, paraCentavos((k.totalLaborValue ?? 0) + (k.totalMaterialValue ?? 0)));
  const aditivosCentavos = aditivos.reduce((s, a) => s + paraCentavos((a.totalLaborValue ?? 0) + (a.totalMaterialValue ?? 0)), 0);
  const obras = new Set((k.buildings ?? []).flatMap((o) => (o.buildingId ? [o.buildingId] : [])));
  return {
    tipo: "contrato",
    idOrigem: `con:${chave}:${obraOrigemId}`,
    obraOrigemId,
    numero: chave.replace("/", " "),
    fornecedorOrigem: codigoTexto(k.supplierId) || null,
    fornecedor: texto(k.supplierName),
    descricao: texto(k.object),
    data: dataISO(k.contractDate),
    prazo: dataISO(k.endDate),
    situacao: situacaoDe(k.statusApproval === "DISAPPROVED", k.consistent === false, k.isAuthorized === true),
    atrasado: false,
    totalCentavos,
    obrasAtendidas: Math.max(1, obras.size),
    intacto: medicoes.length === 0 && (k.status ?? "PENDING") === "PENDING",
    aberto,
    tituloPrevisao: null,
    contrato: chave,
    aditivos: aditivos.length,
    aditivosCentavos,
    medicoes: [...medicoes].sort((a, b) => a.numero - b.numero),
    assinatura: [k.status, totalCentavos, `${aditivos.length}:${aditivosCentavos}`, ...medicoes.map((m) => `${m.numero}:${m.valorCentavos}:${m.aLiberarCentavos}`).sort()].join("|"),
  };
}

export type UnidadeDoContrato = { id: string; nome: string | null; itens: ItemContrato[] };
/** Itens medidos numa medição que ainda não foi liberada. */
export type ItensDaMedicao = { medicao: MedicaoErp; itens: ItemMedicao[] };

const folha = (i: ItemContrato) => (i.resourceId !== null && i.resourceId !== undefined) || (i.workItemId !== null && i.workItemId !== undefined);
const precoDe = (i: ItemContrato) => (i.laborPrice ?? 0) + (i.materialPrice ?? 0);

/**
 * Saldo do contrato na obra: o que falta medir em cada item (quantidade contratada menos a medida, no rateio do
 * orçamento) mais o que foi medido e ainda não virou título. Obra que não apropria por item não informa o medido de
 * cada um: aí vale o contratado menos a soma das medições.
 */
export function detalheDoContrato(c: CompromissoErp, unidades: UnidadeDoContrato[], pendentes: ItensDaMedicao[]): DetalheCompromissoErp {
  const itens = unidades.flatMap((u) => u.itens.filter(folha).map((item) => ({ unidade: u, item, valor: paraCentavos((item.quantity ?? 0) * precoDe(item)) })));
  const medido = c.medicoes.reduce((s, m) => s + m.valorCentavos, 0);
  const avisos: string[] = [];
  const fatias: FatiaCompromisso[] = [];
  /** Id do item do orçamento → posição na EDT: a medição só traz o id. */
  const edtDoItem = new Map<string, string>();

  let medidoNosItens = 0;
  const semItem: typeof itens = [];
  for (const { unidade, item, valor } of itens) {
    const partes = item.buildingAppropriations ?? [];
    if (partes.length === 0) {
      semItem.push({ unidade, item, valor });
      continue;
    }
    for (const a of partes) {
      const itemCodigo = texto(a.wbsCode) ?? codigoTexto(a.sheetItemId);
      if (a.sheetItemId !== null && a.sheetItemId !== undefined) edtDoItem.set(codigoTexto(a.sheetItemId), itemCodigo);
      const contratado = a.quantity ?? ((item.quantity ?? 0) * (a.percentage ?? 0)) / 100;
      const jaMedido = Math.max(0, a.measuredQuantity ?? 0);
      medidoNosItens += paraCentavos(jaMedido * precoDe(item));
      if (!c.aberto) continue;
      fatias.push({
        unidadeCodigo: codigoDaUnidade(c.obraOrigemId, a.buildingUnitId ?? unidade.id),
        unidadeNome: codigoTexto(a.buildingUnitId ?? unidade.id) === unidade.id ? unidade.nome : null,
        itemCodigo,
        saldoCentavos: paraCentavos(Math.max(0, contratado - jaMedido) * precoDe(item)),
      });
    }
  }

  const contratadoNosItens = itens.reduce((s, i) => s + i.valor, 0);
  const umaObra = c.obrasAtendidas === 1;
  const valorCentavos = itens.length > 0 ? contratadoNosItens : c.totalCentavos;
  // Sem itens, só dá para saber o saldo se o contrato inteiro for desta obra.
  const saldoConhecido = itens.length > 0 || umaObra || !c.aberto;
  if (c.aberto) {
    const semApropriacao = itens.length > 0 ? semItem.reduce((s, i) => s + i.valor, 0) : umaObra ? c.totalCentavos : 0;
    const falta = Math.max(0, semApropriacao - Math.max(0, medido - medidoNosItens));
    if (semItem.length > 0) {
      ratear(falta, semItem.map((i) => i.valor)).forEach((valor, k) =>
        fatias.push({ unidadeCodigo: codigoDaUnidade(c.obraOrigemId, semItem[k]!.unidade.id), unidadeNome: semItem[k]!.unidade.nome, itemCodigo: "", saldoCentavos: valor }),
      );
    } else if (falta > 0) fatias.push({ unidadeCodigo: "", unidadeNome: null, itemCodigo: "", saldoCentavos: falta });
  }

  const nomes = new Map(unidades.map((u) => [codigoDaUnidade(c.obraOrigemId, u.id), u.nome]));
  for (const { medicao, itens: medidos } of pendentes) {
    const partes = medidos.flatMap((i) => {
      const valor = Math.max(0, (i.measuredLaborValue ?? 0) + (i.measuredMaterialValue ?? 0));
      const daUnidade = i.buildingAppropriations?.length ? i.buildingAppropriations : [{ buildingUnitId: i.buildingUnitId, sheetItemId: null, percentage: 100 }];
      return daUnidade.map((a) => ({ unidade: codigoDaUnidade(c.obraOrigemId, a.buildingUnitId ?? i.buildingUnitId), item: codigoTexto(a.sheetItemId), peso: valor * Math.max(0, a.percentage ?? 0) }));
    });
    const lista = partes.length > 0 ? partes : [{ unidade: "", item: "", peso: 1 }];
    ratear(medicao.aLiberarCentavos, lista.map((p) => p.peso)).forEach((valor, k) => {
      const p = lista[k]!;
      fatias.push({ unidadeCodigo: p.unidade, unidadeNome: nomes.get(p.unidade) ?? null, itemCodigo: edtDoItem.get(p.item) ?? p.item, saldoCentavos: valor });
    });
  }

  if (!saldoConhecido) avisos.push(`Contrato ${c.numero}: atende ${c.obrasAtendidas} obras e o ERP não informa os itens desta; o que falta medir ficou fora do comprometido.`);
  // Diferença grande entre os itens e o total: aparece no diário para conferência, sem mudar o número.
  if (itens.length > 0 && umaObra && Math.abs(contratadoNosItens - c.totalCentavos) > Math.max(100, c.totalCentavos * 0.01)) {
    avisos.push(`Contrato ${c.numero}: a soma dos itens (${formatBRL(contratadoNosItens)}) difere do valor do contrato no ERP (${formatBRL(c.totalCentavos)}). O EVCO usa a soma dos itens.`);
  }

  const vigentes = juntar(fatias);
  return {
    saldoConhecido,
    valorCentavos,
    saldoCentavos: somaDe(vigentes),
    aLiberarCentavos: pendentes.reduce((s, p) => s + p.medicao.aLiberarCentavos, 0),
    descricao: c.descricao,
    prazo: c.prazo,
    fatias: vigentes,
    avisos,
  };
}

// ---------- Solicitação de compra ----------

export function solicitacaoDoSienge(i: ItemSolicitacao, obraOrigemId: string): SolicitacaoErp {
  const quantidade = i.quantity ?? null;
  // Sem estimativa o Sienge devolve 0: zero não é um preço.
  const unitario = i.estimatedPrice && i.estimatedPrice > 0 ? i.estimatedPrice : null;
  return {
    idOrigem: `sol:${i.purchaseRequestId}/${i.itemNumber}`,
    obraOrigemId,
    numero: String(i.purchaseRequestId),
    item: i.itemNumber,
    descricao: [texto(i.productDescription), texto(i.detailDescription)].filter(Boolean).join(", ") || `Item ${i.itemNumber}`,
    quantidade,
    unidadeMedida: texto(i.unitySymbol),
    estimadoCentavos: unitario === null || quantidade === null ? null : paraCentavos(unitario * quantidade),
    situacao: situacaoDe(i.disapproved === true, false, i.authorized === true),
  };
}
