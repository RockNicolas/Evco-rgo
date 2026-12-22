import type { z } from "zod";
import type { LancamentoTipo } from "@/lib/domain";
import type { ContadorChamadas } from "../erp/contador";
import { ErroCredenciais, ErroHttp, ErroRede, type OpcoesHttp } from "../erp/http";
import { hojeISO, ultimoDiaDoMes } from "../erp/periodos";
import {
  type AvancoErp,
  type CompromissoErp,
  type ConsultaLancamentos,
  type CriterioPeriodo,
  type DetalheCompromissoErp,
  ErroConfiguracaoErp,
  type ErpAdapter,
  type LoteCompromissos,
  type LoteLancamentos,
  type ObraErp,
  type ParcelaErp,
  type PlanejamentoErp,
  type ResultadoConexao,
  type SolicitacaoErp,
} from "../erp/tipos";
import { type Consulta, SiengeClient, type Limitadores } from "./client";
import {
  type EscalaPercentual,
  type OpcoesMapeamento,
  avancoDaObra,
  itensDoOrcamento,
  orcamentoDosItens,
  parcelaPagarParaLancamentos,
  parcelaReceberParaLancamentos,
} from "./mappers";
import {
  type ItemOrcamento,
  type ParcelaPagar,
  type ParcelaReceber,
  type Pedido,
  aditivoSchema,
  apropriacaoPedidoSchema,
  contratoSchema,
  empreendimentoSchema,
  entregaPedidoSchema,
  itemContratoSchema,
  itemMedicaoSchema,
  itemOrcamentoSchema,
  itemPedidoSchema,
  itemSolicitacaoSchema,
  liberacaoSchema,
  medicaoSchema,
  obraDoContratoSchema,
  parcelaPagarSchema,
  parcelaReceberSchema,
  pedidoSchema,
  respostaBulkSchema,
} from "./schemas";
import {
  type ItemDoPedido,
  type ItensDaMedicao,
  type UnidadeDoContrato,
  chaveContrato,
  contratoParaCompromisso,
  detalheDoContrato,
  detalheDoPedido,
  medicaoDoSienge,
  partesDaChave,
  pedidoParaCompromisso,
  solicitacaoDoSienge,
} from "./suprimentos";

export type ConfigSiengeAdapter = {
  endereco: string;
  usuario: string;
  senha: string;
  /** Indexador de correção cadastrado no Sienge (parâmetro obrigatório do /outcome). */
  indexadorCorrecaoId?: number;
  mapeamento: OpcoesMapeamento;
  escalaPercentual: EscalaPercentual;
  permitirCustom?: boolean;
  http?: OpcoesHttp;
  limitadores?: Limitadores;
  contador?: ContadorChamadas;
  /** Para teste. */
  hoje?: () => string;
};

const TIPO_ROTULO: Record<string, string> = {
  "1": "Obra e centro de custo",
  "2": "Obra",
  "3": "Centro de custo",
  "4": "Centro de custo associado a obra",
};

/** `selectionType` do Sienge: por qual data a parcela é procurada. */
const SELECAO: Record<CriterioPeriodo, string> = { competencia: "B", vencimento: "D", pagamento: "P" };

/** A lista de contratos exige um período de vigência: vai um que cobre todos. */
const VIGENCIA_TODA = { contractStartDate: "2000-01-01", contractEndDate: "2100-12-31" };

/** Mensagem curta de por que um item da resposta foi descartado. */
const motivo = (erro: { issues: { path: PropertyKey[]; message: string }[] }) =>
  erro.issues
    .slice(0, 2)
    .map((i) => `${i.path.join(".") || "(raiz)"}: ${i.message}`)
    .join("; ");

export class SiengeAdapter implements ErpAdapter {
  readonly erp = "sienge" as const;
  private clienteCache?: SiengeClient;
  private readonly hoje: () => string;

  constructor(private readonly cfg: ConfigSiengeAdapter) {
    this.hoje = cfg.hoje ?? (() => hojeISO());
  }

  /** Criado sob demanda: configuração inválida (endereço, credenciais) aparece como erro legível na chamada, não ao construir. */
  private get client(): SiengeClient {
    this.clienteCache ??= new SiengeClient({
      endereco: this.cfg.endereco,
      usuario: this.cfg.usuario,
      senha: this.cfg.senha,
      permitirCustom: this.cfg.permitirCustom,
      http: this.cfg.http,
      limitadores: this.cfg.limitadores,
      contador: this.cfg.contador,
    });
    return this.clienteCache;
  }

  async testarConexao(): Promise<ResultadoConexao> {
    try {
      const pagina = (await this.client.get("rest", "/enterprises", { limit: 1 })) as { resultSetMetadata?: { count?: number } };
      const total = pagina.resultSetMetadata?.count ?? 0;
      return { ok: true, detalhe: `Conectado ao Sienge. ${total} empreendimento(s) disponível(is) para integração.` };
    } catch (erro) {
      return { ok: false, erro: mensagemDeErro(erro) };
    }
  }

  async listarObras(): Promise<ObraErp[]> {
    const obras: ObraErp[] = [];
    for await (const pagina of this.client.paginar("/enterprises")) {
      for (const bruto of pagina) {
        const e = empreendimentoSchema.safeParse(bruto);
        if (!e.success) continue;
        obras.push({
          idOrigem: String(e.data.id),
          nome: (e.data.commercialName || e.data.name || `Empreendimento ${e.data.id}`).trim(),
          tipo: TIPO_ROTULO[e.data.type ?? ""] ?? "Empreendimento",
          empresaOrigem: e.data.companyName ?? null,
        });
      }
    }
    return obras;
  }

  /** GET no bulk que trata 404 ("nenhuma parcela encontrada") como lista vazia. */
  private async bulkLista(caminho: string, consulta: Record<string, string | number | boolean>): Promise<unknown[]> {
    try {
      const json = await this.client.get("bulk", caminho, consulta);
      return respostaBulkSchema.parse(json).data;
    } catch (erro) {
      if (erro instanceof ErroHttp && erro.status === 404) return [];
      throw erro;
    }
  }

  async lerLancamentos(tipo: LancamentoTipo, consulta: ConsultaLancamentos): Promise<LoteLancamentos> {
    const pagar = tipo === "custo";
    const filtro: Record<string, string | number | boolean> =
      consulta.criterio === "titulo"
        ? { billsIds: consulta.titulos.join(",") }
        : { startDate: consulta.periodo.inicio, endDate: consulta.periodo.fim, selectionType: SELECAO[consulta.criterio] };
    if (pagar) {
      if (!this.cfg.indexadorCorrecaoId) {
        throw new ErroConfiguracaoErp("Informe o indexador de correção do Sienge: o contas a pagar exige esse parâmetro.");
      }
      Object.assign(filtro, {
        correctionIndexerId: this.cfg.indexadorCorrecaoId,
        correctionDate: this.hoje(),
        withBankMovements: false,
        withAuthorizations: false,
      });
    }
    const brutos = await this.bulkLista(`/${pagar ? "outcome" : "income"}${consulta.criterio === "titulo" ? "/by-bills" : ""}`, filtro);

    const parcelas: ParcelaErp[] = [];
    const descartadas: string[] = [];
    const origem = consulta.criterio === "titulo" ? "da conferência de títulos" : `do período ${consulta.periodo.inicio} a ${consulta.periodo.fim}`;
    brutos.forEach((bruto, i) => {
      const r = pagar ? parcelaPagarSchema.safeParse(bruto) : parcelaReceberSchema.safeParse(bruto);
      if (!r.success) {
        descartadas.push(`Parcela na posição ${i + 1} ${origem} descartada (dados inesperados): ${motivo(r.error)}`);
        return;
      }
      parcelas.push(pagar ? parcelaPagarParaLancamentos(r.data as ParcelaPagar, this.cfg.mapeamento) : parcelaReceberParaLancamentos(r.data as ParcelaReceber, this.cfg.mapeamento));
    });
    return { parcelas, descartadas };
  }

  private async itensDaObra(obraOrigemId: string, dataDate?: string): Promise<ItemOrcamento[]> {
    const brutos = await this.bulkLista("/building-cost-estimation-items", {
      buildingId: obraOrigemId,
      ...(dataDate ? { dataDate } : {}),
    });
    return brutos.flatMap((b) => {
      const r = itemOrcamentoSchema.safeParse(b);
      return r.success ? [r.data] : [];
    });
  }

  /** Lista paginada da API REST. 404 é "nenhum"; o que vier ilegível vira um aviso em `descartados`. */
  private async restLista<T>(caminho: string, consulta: Consulta, schema: z.ZodType<T>, rotulo: string, descartados: string[]): Promise<T[]> {
    const lidos: T[] = [];
    try {
      for await (const pagina of this.client.paginar(caminho, consulta)) {
        for (const bruto of pagina) {
          const r = schema.safeParse(bruto);
          if (r.success) lidos.push(r.data);
          else descartados.push(`${rotulo}: registro descartado (dados inesperados): ${motivo(r.error)}`);
        }
      }
    } catch (erro) {
      if (!(erro instanceof ErroHttp && erro.status === 404)) throw erro;
    }
    return lidos;
  }

  async listarCompromissos(obraOrigemId: string): Promise<LoteCompromissos> {
    const descartados: string[] = [];
    const daObra = { buildingId: obraOrigemId };
    const pedidos: Pedido[] = [];
    for (const status of ["PENDING", "PARTIALLY_DELIVERED"]) pedidos.push(...(await this.restLista("/purchase-orders", { ...daObra, status }, pedidoSchema, "Pedido de compra", descartados)));
    const contratos = await this.restLista("/supply-contracts/all", { ...daObra, ...VIGENCIA_TODA }, contratoSchema, "Contrato", descartados);
    const temContrato = contratos.length > 0;
    const medicoes = temContrato ? await this.restLista("/supply-contracts/measurements/all", daObra, medicaoSchema, "Medição", descartados) : [];
    const aditivos = temContrato ? await this.restLista("/supply-contracts/addenda", daObra, aditivoSchema, "Aditivo de contrato", descartados) : [];

    const doContrato = (k: { documentId: string; contractNumber: string | number }) => {
      const chave = chaveContrato(k.documentId, k.contractNumber);
      return (x: { documentId: string; contractNumber: string | number }) => chaveContrato(x.documentId, x.contractNumber) === chave;
    };
    return {
      compromissos: [
        ...pedidos.filter((p) => !p.buildingId || String(p.buildingId) === obraOrigemId).map((p) => pedidoParaCompromisso(p, obraOrigemId)),
        ...contratos.flatMap((k) => contratoParaCompromisso(k, obraOrigemId, medicoes.filter(doContrato(k)).map(medicaoDoSienge), aditivos.filter(doContrato(k))) ?? []),
      ],
      descartados,
    };
  }

  async detalharCompromisso(c: CompromissoErp): Promise<DetalheCompromissoErp> {
    const descartados: string[] = [];
    const detalhe = c.tipo === "pedido" ? await this.detalharPedido(c, descartados) : await this.detalharContrato(c, descartados);
    return { ...detalhe, avisos: [...descartados, ...detalhe.avisos] };
  }

  /** Uma consulta para os itens e duas para cada um: entregas e apropriação ao orçamento. */
  private async detalharPedido(c: CompromissoErp, descartados: string[]): Promise<DetalheCompromissoErp> {
    const pedido = `/purchase-orders/${c.idOrigem.replace(/^ped:/, "")}/items`;
    const itens: ItemDoPedido[] = [];
    for (const item of await this.restLista(pedido, {}, itemPedidoSchema, `${c.numero}, itens`, descartados)) {
      itens.push({
        item,
        entregas: await this.restLista(`${pedido}/${item.itemNumber}/delivery-schedules`, {}, entregaPedidoSchema, `${c.numero}, entregas`, descartados),
        apropriacoes: await this.restLista(`${pedido}/${item.itemNumber}/buildings-appropriations`, {}, apropriacaoPedidoSchema, `${c.numero}, apropriação`, descartados),
      });
    }
    return detalheDoPedido(c, itens);
  }

  /** Itens de cada unidade construtiva da obra e os itens das medições que ainda não viraram título. */
  private async detalharContrato(c: CompromissoErp, descartados: string[]): Promise<DetalheCompromissoErp> {
    const contrato = partesDaChave(c.contrato!);
    const naObra = { ...contrato, buildingId: c.obraOrigemId };
    const obras = await this.restLista("/supply-contracts/buildings", contrato, obraDoContratoSchema, `${c.numero}, obras`, descartados);
    const unidades: UnidadeDoContrato[] = [];
    for (const u of obras.filter((o) => String(o.buildingId) === c.obraOrigemId).flatMap((o) => o.constructUnits ?? [])) {
      const id = String(u.id ?? "").trim();
      if (id === "") continue;
      unidades.push({ id, nome: u.name?.trim() || null, itens: await this.restLista("/supply-contracts/items", { ...naObra, buildingUnitId: id }, itemContratoSchema, `${c.numero}, itens`, descartados) });
    }
    const pendentes: ItensDaMedicao[] = [];
    for (const medicao of c.medicoes.filter((m) => m.aLiberarCentavos > 0)) {
      pendentes.push({ medicao, itens: await this.restLista("/supply-contracts/measurements/items", { ...naObra, measurementNumber: medicao.numero }, itemMedicaoSchema, `${c.numero}, medição ${medicao.numero}`, descartados) });
    }
    return detalheDoContrato(c, unidades, pendentes);
  }

  async lerTitulosDaMedicao(contrato: CompromissoErp, medicao: number): Promise<string[]> {
    try {
      const bruto = await this.client.get("rest", "/supply-contracts/measurements/clearing", { ...partesDaChave(contrato.contrato!), buildingId: contrato.obraOrigemId, measurementNumber: medicao });
      const r = liberacaoSchema.safeParse(bruto);
      if (!r.success) return [];
      const titulos = [...(r.data.bills ?? []).map((t) => t.billId), r.data.securityDepositBillId, r.data.exchangeBillId];
      return [...new Set(titulos.flatMap((t) => (t ? [String(t)] : [])))];
    } catch (erro) {
      // 422 = a medição ainda não tem liberação; 404 = não encontrada.
      if (erro instanceof ErroHttp && (erro.status === 404 || erro.status === 422)) return [];
      throw erro;
    }
  }

  async lerSolicitacoes(obraOrigemId: string): Promise<SolicitacaoErp[]> {
    const itens: SolicitacaoErp[] = [];
    for (const purchaseRequestStatus of ["PENDING", "PARTIALLY_ATTENDED"]) {
      const filtro = { buildingId: obraOrigemId, purchaseRequestStatus, purchaseRequestConsistency: "CONSISTENT", disapproved: false, withOpenQuantity: true };
      itens.push(...(await this.restLista("/purchase-requests/all/items", filtro, itemSolicitacaoSchema, "Solicitação de compra", [])).map((i) => solicitacaoDoSienge(i, obraOrigemId)));
    }
    return itens;
  }

  /** POST /hooks: o Sienge passará a chamar `url` com o header `Authorization: Bearer <token>`. */
  async registrarWebhook(entrada: { url: string; token: string; eventos: string[] }): Promise<{ id: string }> {
    const r = (await this.client.post("rest", "/hooks", { url: entrada.url, token: entrada.token, events: entrada.eventos })) as { id?: string };
    return { id: String(r.id ?? "") };
  }

  /**
   * Orçamento e avanço saem da mesma consulta (`dataDate` = data do % de execução), então a leitura mais
   * recente serve para os dois. Do mês mais novo para o mais antigo: se a obra não tem orçamento, para
   * na primeira.
   */
  async lerPlanejamento(obraOrigemId: string, meses: string[]): Promise<PlanejamentoErp> {
    const hoje = this.hoje();
    let atuais: ItemOrcamento[] | null = null;
    const avanco: AvancoErp[] = [];
    for (const mes of meses.length > 0 ? [...meses].sort().reverse() : [null]) {
      const fim = mes ? ultimoDiaDoMes(mes) : null;
      const itens = await this.itensDaObra(obraOrigemId, fim && fim > hoje ? hoje : (fim ?? undefined));
      atuais ??= itens;
      if (itens.length === 0) break;
      const a = mes ? avancoDaObra(itens, this.cfg.escalaPercentual) : null;
      if (a) avanco.unshift({ obraOrigemId, competencia: `${mes}-01`, ...a });
    }
    return { orcamento: orcamentoDosItens(atuais ?? []), itens: itensDoOrcamento(atuais ?? [], this.cfg.escalaPercentual), avanco };
  }
}

/** Texto para o usuário a partir de qualquer falha ao falar com o Sienge. */
export function mensagemDeErro(erro: unknown): string {
  if (erro instanceof ErroCredenciais) return erro.message;
  if (erro instanceof ErroConfiguracaoErp) return erro.message;
  if (erro instanceof ErroRede) return erro.message;
  if (erro instanceof ErroHttp) {
    let detalhe = "";
    try {
      const j = JSON.parse(erro.corpo) as { clientMessage?: string; userMessage?: string[]; developerMessage?: string };
      detalhe = j.clientMessage ?? j.userMessage?.[0] ?? j.developerMessage ?? "";
    } catch {
      detalhe = erro.corpo.slice(0, 160);
    }
    if (erro.status === 429) {
      return "O ERP recusou novas consultas por excesso de uso (429). O limite por minuto é respeitado pelo EVCO, então deve ser a cota diária do pacote contratado no Sienge.";
    }
    return `${erro.message}${detalhe ? ` ${detalhe}` : ""}`.trim();
  }
  if (erro instanceof Error) {
    // Erros do banco (drizzle) trazem o motivo real em `cause`.
    const causa = (erro as { cause?: unknown }).cause;
    const detalhe = causa instanceof Error && causa.message ? ` — ${causa.message}` : "";
    return `${(erro.message.split(/\r?\n/)[0] ?? "").trim()}${detalhe}`.slice(0, 600);
  }
  return "Falha desconhecida.";
}
