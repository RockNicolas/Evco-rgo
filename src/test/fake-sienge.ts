import { type IncomingMessage, type Server, type ServerResponse, createServer } from "node:http";
import type { AddressInfo } from "node:net";

/**
 * Servidor que imita a API do Sienge (rotas, Basic Auth, paginação e formatos dos OpenAPI de
 * api.sienge.com.br/docs) para testar a integração SEM credenciais reais. Falhas (429/500) podem
 * ser injetadas para exercitar retry e backoff.
 */
export type DadosFakeSienge = {
  empreendimentos: Record<string, unknown>[];
  parcelasPagar: Record<string, unknown>[];
  parcelasReceber: Record<string, unknown>[];
  itensOrcamento: Record<string, unknown>[];
  /** true = na leitura por pagamento, devolve só as baixas do período (a documentação não esclarece). */
  baixasSoDoPeriodo?: boolean;
  /** Suprimentos (opcionais: a maioria dos testes não usa). Itens, entregas e apropriações vão dentro de cada pedido. */
  pedidos?: PedidoFake[];
  contratos?: ContratoFake[];
  solicitacoes?: Record<string, unknown>[];
  /** true = o usuário da API não tem acesso aos recursos de suprimentos (403). */
  semAcessoASuprimentos?: boolean;
};

type Registro = Record<string, unknown>;
/** O pedido como a lista devolve e, à parte, o que as consultas de detalhe devolvem. */
export type PedidoFake = Registro & { id: number; _itens?: { item: Registro; entregas?: Registro[]; apropriacoes?: Registro[] }[] };
export type ContratoFake = Registro & {
  documentId: string;
  contractNumber: string;
  /** Unidades construtivas de cada obra, com os itens. */
  _unidades?: { buildingId: number; id: number; name: string; itens: Registro[] }[];
  _medicoes?: (Registro & { buildingId: number; measurementNumber: number; _itens?: Registro[]; _titulos?: number[] })[];
  _aditivos?: (Registro & { buildingId: number })[];
};

export type FakeSienge = {
  /** Base para usar como "endereço" da integração (com permitirCustom). */
  url: string;
  subdominio: string;
  dados: DadosFakeSienge;
  /** Quantas requisições chegaram, por caminho (sem o prefixo). */
  chamadas: Map<string, number>;
  /** Todas as requisições, na ordem (caminho + query). */
  log: { caminho: string; query: URLSearchParams; em: number }[];
  /** Falhas a injetar nas PRÓXIMAS requisições (decrementa a cada uso). */
  falhas: { http429?: number; http500?: number; retryAfter?: number };
  hooks: { id: string; url: string; events: string[] }[];
  fechar: () => Promise<void>;
};

export const CREDENCIAIS_FAKE = { usuario: "api-teste", senha: "senha-da-api" };

const json = (res: ServerResponse, status: number, corpo: unknown, headers: Record<string, string> = {}) => {
  res.writeHead(status, { "Content-Type": "application/json", ...headers });
  res.end(JSON.stringify(corpo));
};

const dentro = (data: unknown, inicio: string, fim: string) => typeof data === "string" && data.slice(0, 10) >= inicio && data.slice(0, 10) <= fim;

export async function iniciarFakeSienge(subdominio = "demo"): Promise<FakeSienge> {
  const estado: FakeSienge = {
    url: "",
    subdominio,
    dados: { empreendimentos: [], parcelasPagar: [], parcelasReceber: [], itensOrcamento: [] },
    chamadas: new Map(),
    log: [],
    falhas: {},
    hooks: [],
    fechar: async () => undefined,
  };

  const tratar = async (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const prefixo = `/${subdominio}/public/api`;
    if (!url.pathname.startsWith(prefixo)) return json(res, 404, { status: 404, developerMessage: "rota desconhecida" });
    const caminho = url.pathname.slice(prefixo.length);

    estado.chamadas.set(caminho, (estado.chamadas.get(caminho) ?? 0) + 1);
    estado.log.push({ caminho, query: url.searchParams, em: Date.now() });

    const esperado = `Basic ${Buffer.from(`${CREDENCIAIS_FAKE.usuario}:${CREDENCIAIS_FAKE.senha}`).toString("base64")}`;
    if (req.headers.authorization !== esperado) return json(res, 401, { status: 401, developerMessage: "Unauthorized" });

    if (estado.falhas.http429 && estado.falhas.http429 > 0) {
      estado.falhas.http429--;
      return json(res, 429, { status: 429, developerMessage: "Too many requests" }, { "Retry-After": String(estado.falhas.retryAfter ?? 0) });
    }
    if (estado.falhas.http500 && estado.falhas.http500 > 0) {
      estado.falhas.http500--;
      return json(res, 500, { status: 500, developerMessage: "Erro interno" });
    }

    const { dados } = estado;

    if (req.method === "GET" && caminho === "/v1/enterprises") {
      const limit = Math.min(200, Number(url.searchParams.get("limit") ?? 100));
      const offset = Number(url.searchParams.get("offset") ?? 0);
      return json(res, 200, {
        resultSetMetadata: { count: dados.empreendimentos.length, offset, limit },
        results: dados.empreendimentos.slice(offset, offset + limit),
      });
    }

    if (req.method === "GET" && (caminho === "/bulk-data/v1/outcome" || caminho === "/bulk-data/v1/income")) {
      const pagar = caminho.endsWith("outcome");
      const q = url.searchParams;
      for (const obrigatorio of pagar ? ["startDate", "endDate", "selectionType", "correctionIndexerId", "correctionDate"] : ["startDate", "endDate", "selectionType"]) {
        if (!q.get(obrigatorio)) return json(res, 400, { status: 400, developerMessage: `parâmetro obrigatório ausente: ${obrigatorio}` });
      }
      const [inicio, fim] = [q.get("startDate")!, q.get("endDate")!];
      const parcelas = pagar ? dados.parcelasPagar : dados.parcelasReceber;
      const selecao = q.get("selectionType")!.toUpperCase();
      const campoBaixas = pagar ? "payments" : "receipts";
      const baixasNoPeriodo = (p: Record<string, unknown>) => ((p[campoBaixas] as { paymentDate?: string }[] | undefined) ?? []).filter((b) => dentro(b.paymentDate, inicio, fim));
      const lista =
        selecao === "P"
          ? parcelas.filter((p) => baixasNoPeriodo(p).length > 0).map((p) => (dados.baixasSoDoPeriodo ? { ...p, [campoBaixas]: baixasNoPeriodo(p) } : p))
          : parcelas.filter((p) => dentro(p[({ I: "issueDate", D: "dueDate" } as Record<string, string>)[selecao] ?? "billDate"], inicio, fim));
      // Como o Sienge real: nenhuma parcela => 404.
      if (lista.length === 0) return json(res, 404, { status: 404, developerMessage: "Parcelas não encontradas", clientMessage: "Nenhuma parcela encontrada." });
      return json(res, 200, { data: lista });
    }

    if (req.method === "GET" && (caminho === "/bulk-data/v1/outcome/by-bills" || caminho === "/bulk-data/v1/income/by-bills")) {
      const titulos = (url.searchParams.get("billsIds") ?? "").split(",").filter(Boolean);
      if (titulos.length === 0) return json(res, 400, { status: 400, developerMessage: "parâmetro obrigatório ausente: billsIds" });
      const lista = (caminho.includes("outcome") ? dados.parcelasPagar : dados.parcelasReceber).filter((p) => titulos.includes(String(p.billId)));
      if (lista.length === 0) return json(res, 404, { status: 404, developerMessage: "Parcelas não encontradas" });
      return json(res, 200, { data: lista });
    }

    if (req.method === "GET" && caminho === "/bulk-data/v1/building-cost-estimation-items") {
      const obra = url.searchParams.get("buildingId");
      const itens = dados.itensOrcamento.filter((i) => !obra || String(i.buildingId) === obra);
      return json(res, 200, { data: itens });
    }

    if (req.method === "GET" && /^\/v1\/(purchase-orders|supply-contracts|purchase-requests)\//.test(`${caminho}/`)) {
      if (dados.semAcessoASuprimentos) return json(res, 403, { status: 403, developerMessage: "Permission denied" });
      const resposta = suprimentos(dados, caminho.slice("/v1".length), url.searchParams);
      return json(res, resposta.status, resposta.corpo);
    }

    if (caminho === "/v1/hooks") {
      if (req.method === "GET") return json(res, 200, { resultSetMetadata: { count: estado.hooks.length, offset: 0, limit: 100 }, results: estado.hooks });
      if (req.method === "POST") {
        const corpo = JSON.parse(await lerCorpo(req)) as { url: string; events: string[] };
        const hook = { id: `hook-${estado.hooks.length + 1}`, url: corpo.url, events: corpo.events };
        estado.hooks.push(hook);
        return json(res, 200, hook);
      }
    }

    return json(res, 404, { status: 404, developerMessage: "rota desconhecida" });
  };

  const servidor: Server = createServer((req, res) => {
    tratar(req, res).catch((e) => json(res, 500, { status: 500, developerMessage: String(e) }));
  });
  await new Promise<void>((resolve) => servidor.listen(0, "127.0.0.1", resolve));
  const { port } = servidor.address() as AddressInfo;
  estado.url = `http://127.0.0.1:${port}/${subdominio}`;
  estado.fechar = () => new Promise((resolve) => servidor.close(() => resolve()));
  return estado;
}

/** Tira o que só existe no servidor falso ("_itens", "_medicoes"...). */
const publico = (r: Registro) => Object.fromEntries(Object.entries(r).filter(([k]) => !k.startsWith("_")));

function suprimentos(dados: DadosFakeSienge, caminho: string, q: URLSearchParams): { status: number; corpo: unknown } {
  const falta = (...nomes: string[]) => nomes.find((n) => !q.get(n));
  const erro = (status: number, developerMessage: string) => ({ status, corpo: { status, developerMessage } });
  const pagina = (lista: Registro[]) => {
    const limit = Math.min(200, Number(q.get("limit") ?? 100));
    const offset = Number(q.get("offset") ?? 0);
    return { status: 200, corpo: { resultSetMetadata: { count: lista.length, offset, limit }, results: lista.slice(offset, offset + limit).map(publico) } };
  };
  const obra = q.get("buildingId");
  const daObra = (r: Registro) => !obra || String(r.buildingId) === obra;

  if (caminho === "/purchase-orders") return pagina((dados.pedidos ?? []).filter((p) => daObra(p) && (!q.get("status") || p.status === q.get("status"))));
  const doPedido = /^\/purchase-orders\/(\d+)\/items(?:\/(\d+)\/(delivery-schedules|buildings-appropriations))?$/.exec(caminho);
  if (doPedido) {
    const pedido = (dados.pedidos ?? []).find((p) => String(p.id) === doPedido[1]);
    if (!pedido) return erro(404, "Pedido não encontrado");
    const itens = pedido._itens ?? [];
    if (!doPedido[2]) return pagina(itens.map((i) => i.item));
    const item = itens.find((i) => String(i.item.itemNumber) === doPedido[2]);
    return pagina((doPedido[3] === "delivery-schedules" ? item?.entregas : item?.apropriacoes) ?? []);
  }

  if (caminho.startsWith("/supply-contracts/")) {
    const contratos = dados.contratos ?? [];
    const noContrato = (k: ContratoFake) => (!q.get("documentId") || k.documentId === q.get("documentId")) && (!q.get("contractNumber") || k.contractNumber === q.get("contractNumber"));
    const chave = (k: ContratoFake) => ({ documentId: k.documentId, contractNumber: k.contractNumber });
    const medicoes = contratos.filter(noContrato).flatMap((k) => (k._medicoes ?? []).filter(daObra).map((m) => ({ ...chave(k), ...m })));
    const daMedicao = () => medicoes.find((m) => String(m.measurementNumber) === q.get("measurementNumber"));
    switch (caminho.slice("/supply-contracts".length)) {
      case "/all": {
        const ausente = falta("contractStartDate", "contractEndDate");
        if (ausente) return erro(400, `parâmetro obrigatório ausente: ${ausente}`);
        return pagina(contratos.filter((k) => !obra || ((k.buildings as { buildingId: number }[] | undefined) ?? []).some((b) => String(b.buildingId) === obra)));
      }
      case "/buildings": {
        const ausente = falta("documentId", "contractNumber");
        if (ausente) return erro(400, `parâmetro obrigatório ausente: ${ausente}`);
        const unidades = contratos.filter(noContrato).flatMap((k) => k._unidades ?? []);
        return pagina([...new Set(unidades.map((u) => u.buildingId))].map((buildingId) => ({ buildingId, constructUnits: unidades.filter((u) => u.buildingId === buildingId).map((u) => ({ id: u.id, name: u.name })) })));
      }
      case "/items": {
        const ausente = falta("documentId", "contractNumber", "buildingId", "buildingUnitId");
        if (ausente) return erro(400, `parâmetro obrigatório ausente: ${ausente}`);
        return pagina(contratos.filter(noContrato).flatMap((k) => (k._unidades ?? []).filter((u) => daObra(u) && String(u.id) === q.get("buildingUnitId")).flatMap((u) => u.itens)));
      }
      case "/addenda":
        return pagina(contratos.filter(noContrato).flatMap((k) => (k._aditivos ?? []).filter(daObra).map((a) => ({ ...chave(k), ...a }))));
      case "/measurements/all":
        return pagina(medicoes);
      case "/measurements/items":
        return pagina(daMedicao()?._itens ?? []);
      case "/measurements/clearing": {
        const m = daMedicao();
        if (!m) return erro(404, "Medição não encontrada");
        // Como o Sienge real: medição sem liberação => 422.
        return m._titulos ? { status: 200, corpo: { bills: m._titulos.map((billId) => ({ billId })) } } : erro(422, "Medição sem liberação");
      }
    }
  }

  if (caminho === "/purchase-requests/all/items") return pagina((dados.solicitacoes ?? []).filter((s) => daObra(s) && (!q.get("purchaseRequestStatus") || s.purchaseRequestStatus === q.get("purchaseRequestStatus"))));
  return erro(404, "rota desconhecida");
}

function lerCorpo(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let texto = "";
    req.on("data", (c) => (texto += c));
    req.on("end", () => resolve(texto));
    req.on("error", reject);
  });
}

// ---------- Fábricas de dados (no formato dos OpenAPI do Sienge) ----------

export const empreendimento = (id: number, nome: string, type = "1") => ({
  id,
  name: nome,
  commercialName: nome,
  type,
  companyId: 1,
  companyName: "Construtora Demo",
});

export const parcelaPagarFake = (installmentId: number, extra: Record<string, unknown> = {}) => ({
  companyId: 1,
  billId: installmentId * 10,
  installmentId,
  creditorName: "Fornecedor Teste",
  documentIdentificationId: "NF",
  documentNumber: String(installmentId),
  forecastDocument: null,
  originalAmount: 1000,
  balanceAmount: 0,
  dueDate: "2026-03-20",
  issueDate: "2026-03-05",
  billDate: "2026-03-01",
  paymentsCategories: [{ costCenterId: 101, financialCategoryId: "2.01.01", financialCategoryName: "Materiais de construção", financialCategoryRate: 100 }],
  buildingsCosts: [{ buildingId: 101, rate: 100 }],
  payments: [{ sequencialNumber: 1, operationTypeName: "Pagamento", grossAmount: 1000, netAmount: 1000, paymentDate: "2026-03-18" }],
  ...extra,
});

export const parcelaReceberFake = (installmentId: number, extra: Record<string, unknown> = {}) => ({
  companyId: 1,
  billId: installmentId * 10,
  installmentId,
  clientName: "Cliente Teste",
  documentIdentificationId: "MED",
  documentNumber: String(installmentId),
  documentForecast: "N",
  originalAmount: 5000,
  balanceAmount: 0,
  dueDate: "2026-04-10",
  billDate: "2026-03-31",
  receiptsCategories: [{ costCenterId: 101, financialCategoryId: "1.01.01", financialCategoryName: "Medições", financialCategoryRate: 100 }],
  receipts: [{ sequencialNumber: 1, operationTypeName: "Recebimento", grossAmount: 5000, netAmount: 5000, paymentDate: "2026-04-05" }],
  ...extra,
});

export const itemOrcamentoFake = (extra: Record<string, unknown>) => ({ buildingId: 101, buildingName: "Obra Demo", versionNumber: 1, ...extra });

/** Pedido de um item só, 100 unidades a R$ 10, tudo por entregar. `falta` = quantas unidades ainda não chegaram. */
export const pedidoFake = (id: number, extra: Partial<PedidoFake> & { falta?: number; item?: string } = {}): PedidoFake => {
  const { falta = 100, item = "01.001", ...resto } = extra;
  return {
    id,
    formattedPurchaseOrderId: String(id),
    status: falta === 100 ? "PENDING" : "PARTIALLY_DELIVERED",
    authorized: true,
    disapproved: false,
    deliveryLate: false,
    consistent: "CONSISTENT",
    supplierId: 7,
    buildingId: 101,
    date: "2026-03-01",
    totalAmount: 1000,
    modifiedAt: "2026-03-01T10:00:00",
    _itens: [
      {
        item: { itemNumber: 1, resourceDescription: "Cimento CP II", quantity: 100, unitPrice: 10, netPrice: 10 },
        entregas: [{ sheduledDate: "2026-04-10", sheduledQuantity: 100, deliveredQuantity: 100 - falta, openQuantity: falta }],
        apropriacoes: [{ buildingId: 101, buildingUnitId: 1, costEstimationItemReference: item, percentage: 100 }],
      },
    ],
    ...resto,
  };
};

/** Contrato de R$ 5.000 na obra 101: 100 m² a R$ 50, sem nada medido. */
export const contratoFake = (numero: string, extra: Partial<ContratoFake> & { medido?: number; item?: string } = {}): ContratoFake => {
  const { medido = 0, item = "02.001", ...resto } = extra;
  return {
    documentId: "CT",
    contractNumber: numero,
    supplierId: 8,
    supplierName: "Empreiteira Exemplo",
    status: medido === 0 ? "PENDING" : "PARTIALLY_MEASURED",
    statusApproval: "APPROVED",
    isAuthorized: true,
    consistent: true,
    contractDate: "2026-02-01",
    endDate: "2026-12-31",
    object: "Alvenaria",
    contractType: "CONTRACTOR",
    totalLaborValue: 5000,
    totalMaterialValue: 0,
    buildings: [{ buildingId: 101 }],
    _unidades: [
      {
        buildingId: 101,
        id: 1,
        name: "Torre A",
        itens: [{ resourceId: null, workItemId: 55, quantity: 100, laborPrice: 50, materialPrice: 0, buildingAppropriations: [{ buildingUnitId: 1, sheetItemId: 900, wbsCode: item, percentage: 100, quantity: 100, measuredQuantity: medido }] }],
      },
    ],
    ...resto,
  };
};

export const medicaoFake = (numero: number, valor: number, extra: Record<string, unknown> = {}) => ({
  buildingId: 101,
  measurementNumber: numero,
  statusApproval: "APPROVED",
  authorized: true,
  consistent: true,
  finalized: true,
  measurementDate: "2026-03-10",
  dueDate: "2026-03-30",
  totalLaborValue: valor,
  totalMaterialValue: 0,
  netValue: valor,
  valueToRelease: 0,
  ...extra,
});

export const solicitacaoFake = (numero: number, extra: Record<string, unknown> = {}) => ({
  purchaseRequestId: numero,
  itemNumber: 1,
  buildingId: 101,
  purchaseRequestStatus: "PENDING",
  productDescription: "Tinta acrílica",
  detailDescription: null,
  quantity: 20,
  estimatedPrice: 90.5,
  unitySymbol: "gl",
  authorized: true,
  disapproved: false,
  ...extra,
});
