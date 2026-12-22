import { describe, expect, it } from "vitest";
import {
  avancoDaObra,
  grupoDoInsumo,
  itensDoOrcamento,
  orcamentoDosItens,
  paraCentavos,
  parcelaPagarParaLancamentos,
  parcelaReceberParaLancamentos,
} from "./mappers";
import { itemOrcamentoSchema, parcelaPagarSchema, parcelaReceberSchema } from "./schemas";

describe("paraCentavos", () => {
  it("arredonda sem erro de ponto flutuante", () => {
    expect(paraCentavos(1234.56)).toBe(123456);
    expect(paraCentavos(0.1 + 0.2)).toBe(30);
    expect(paraCentavos(19.99)).toBe(1999);
    expect(paraCentavos(-5.5)).toBe(-550);
    expect(paraCentavos(null)).toBe(0);
    expect(paraCentavos(undefined)).toBe(0);
    expect(paraCentavos(Number.NaN)).toBe(0);
  });
});

// Exemplo no formato do bulk-data /outcome (campos do OpenAPI do Sienge).
const parcelaPagar = (extra: Record<string, unknown> = {}) =>
  parcelaPagarSchema.parse({
    companyId: 1,
    billId: 5001,
    installmentId: 9001,
    creditorName: "Cimento Forte Ltda",
    documentIdentificationId: "NF",
    documentNumber: "1234",
    forecastDocument: null,
    originalAmount: 10000,
    balanceAmount: 4000,
    dueDate: "2026-03-20",
    issueDate: "2026-03-05",
    billDate: "2026-03-01",
    paymentsCategories: [
      { costCenterId: 101, financialCategoryId: "2.01.01", financialCategoryName: "Materiais de construção", financialCategoryRate: 60 },
      { costCenterId: 102, financialCategoryId: "2.01.01", financialCategoryName: "Materiais de construção", financialCategoryRate: 40 },
    ],
    buildingsCosts: [
      { buildingId: 101, buildingUnitId: 1, buildingUnitName: "Torre A", costEstimationSheetId: "7001", costEstimationSheetName: "Concreto usinado", rate: 60 },
      { buildingId: 102, buildingUnitId: 1, buildingUnitName: "Bloco único", costEstimationSheetId: 8001, costEstimationSheetName: "Concreto", rate: 40 },
    ],
    payments: [{ sequencialNumber: 1, operationTypeName: "Pagamento", grossAmount: 6000, netAmount: 5900, paymentDate: "2026-03-18" }],
    ...extra,
  });

describe("parcelaPagarParaLancamentos", () => {
  it("separa o pago (realizado) do saldo (a realizar) e rateia entre as obras", () => {
    const { itens, avisos } = parcelaPagarParaLancamentos(parcelaPagar());
    expect(avisos).toEqual([]);
    expect(itens).toHaveLength(4); // 2 obras × (1 baixa + saldo)

    const por = (obra: string, situacao: string) => itens.find((i) => i.obraOrigemId === obra && i.situacao === situacao)!;
    expect(por("101", "realizado")).toMatchObject({ valorCentavos: 354_000, dataLiquidacao: "2026-03-18", dataCompetencia: "2026-03-01", tipo: "custo" });
    expect(por("102", "realizado").valorCentavos).toBe(236_000);
    expect(por("101", "a_realizar")).toMatchObject({ valorCentavos: 240_000, dataVencimento: "2026-03-20", dataLiquidacao: null });
    expect(por("102", "a_realizar").valorCentavos).toBe(160_000);

    // Realizado + saldo = valor líquido pago + saldo.
    expect(itens.reduce((s, i) => s + i.valorCentavos, 0)).toBe(590_000 + 400_000);
  });

  it("leva o código do fornecedor e o módulo que gerou o título, para casar com pedidos e contratos", () => {
    const { itens, credorOrigem } = parcelaPagarParaLancamentos(parcelaPagar({ creditorId: 7, originId: "ac" }));
    expect(credorOrigem).toBe("7"); // as baixas sem pagamento usam o da parcela
    expect(itens.every((i) => i.credorOrigem === "7" && i.moduloOrigem === "AC")).toBe(true);
    // Leitura antiga ou ERP que não informa: fica sem, em vez de um código vazio que casaria com outro vazio.
    expect(parcelaPagarParaLancamentos(parcelaPagar({ creditorId: " ", originId: "" })).itens[0]).toMatchObject({ credorOrigem: null, moduloOrigem: null });
    expect(parcelaPagarParaLancamentos(parcelaPagar()).itens[0]).toMatchObject({ credorOrigem: null, moduloOrigem: null });
  });

  it("usa o valor bruto quando configurado", () => {
    const { itens } = parcelaPagarParaLancamentos(parcelaPagar(), { valorPagamento: "bruto" });
    const realizado = itens.filter((i) => i.situacao === "realizado").reduce((s, i) => s + i.valorCentavos, 0);
    expect(realizado).toBe(600_000);
  });

  it("os ids de origem são estáveis, únicos e levam título e parcela", () => {
    const { itens, documento } = parcelaPagarParaLancamentos(parcelaPagar());
    const ids = itens.map((i) => i.idOrigem);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain("out:5001/9001:p1:101:2.01.01");
    expect(ids).toContain("out:5001/9001:saldo:102:2.01.01");
    expect(documento).toEqual({ titulo: "5001", parcela: "9001" });
    expect(itens.every((i) => i.titulo === "5001" && i.parcela === "9001")).toBe(true);
    expect(itens[0]!.descricao).toBe("Título 5001, parcela 9001: pagamento");
    // Mesma parcela, mesmo resultado.
    expect(parcelaPagarParaLancamentos(parcelaPagar()).itens.map((i) => i.idOrigem)).toEqual(ids);
  });

  it("parcela totalmente paga não gera saldo; sem pagamento vira só saldo", () => {
    const paga = parcelaPagarParaLancamentos(parcelaPagar({ balanceAmount: 0, payments: [{ sequencialNumber: 1, netAmount: 10000, grossAmount: 10000, paymentDate: "2026-03-10" }] }));
    expect(paga.itens.every((i) => i.situacao === "realizado")).toBe(true);

    const aberta = parcelaPagarParaLancamentos(parcelaPagar({ balanceAmount: 10000, payments: [] }));
    expect(aberta.itens.every((i) => i.situacao === "a_realizar")).toBe(true);
    expect(aberta.itens.reduce((s, i) => s + i.valorCentavos, 0)).toBe(1_000_000);
  });

  it("documento de previsão marca só o saldo como previsão", () => {
    const { itens } = parcelaPagarParaLancamentos(parcelaPagar({ forecastDocument: "PREV-77" }));
    expect(itens.filter((i) => i.situacao === "a_realizar").every((i) => i.isPrevisao)).toBe(true);
    expect(itens.filter((i) => i.situacao === "realizado").every((i) => !i.isPrevisao)).toBe(true);
    expect(parcelaPagarParaLancamentos(parcelaPagar()).itens.some((i) => i.isPrevisao)).toBe(false);
  });

  it("documento de previsão igual a 'N' não é previsão", () => {
    for (const nao of ["N", "n", "Não", "", null]) {
      expect(parcelaPagarParaLancamentos(parcelaPagar({ forecastDocument: nao })).itens.some((i) => i.isPrevisao)).toBe(false);
    }
    expect(parcelaPagarParaLancamentos(parcelaPagar({ forecastDocument: "S" })).itens.some((i) => i.isPrevisao)).toBe(true);
  });

  it("a parcela 1 de dois títulos diferentes não se confunde (o número da parcela se repete no Sienge)", () => {
    const a = parcelaPagarParaLancamentos(parcelaPagar({ billId: 10, installmentId: 1 })).itens.map((i) => i.idOrigem);
    const b = parcelaPagarParaLancamentos(parcelaPagar({ billId: 20, installmentId: 1 })).itens.map((i) => i.idOrigem);
    expect(a.filter((id) => b.includes(id))).toEqual([]);
  });

  it("leva a apropriação ao orçamento: obra, unidade construtiva, item e percentual", () => {
    const { itens } = parcelaPagarParaLancamentos(parcelaPagar());
    expect(itens[0]!.apropriacoes).toEqual([
      { obraOrigemId: "101", unidadeCodigo: "101/1", unidadeNome: "Torre A", itemCodigo: "7001", itemNome: "Concreto usinado", percentual: 60 },
      { obraOrigemId: "102", unidadeCodigo: "102/1", unidadeNome: "Bloco único", itemCodigo: "8001", itemNome: "Concreto", percentual: 40 },
    ]);
  });

  it("apropriação: soma fatias repetidas do mesmo item; sem ela, a lista vem vazia (distorção)", () => {
    const repetida = parcelaPagar({ buildingsCosts: [{ buildingId: 101, costEstimationSheetId: "7", rate: 25 }, { buildingId: 101, costEstimationSheetId: 7, rate: 75 }] });
    expect(parcelaPagarParaLancamentos(repetida).itens[0]!.apropriacoes).toEqual([
      { obraOrigemId: "101", unidadeCodigo: "", unidadeNome: null, itemCodigo: "7", itemNome: null, percentual: 100 },
    ]);
    for (const sem of [[], null]) {
      expect(parcelaPagarParaLancamentos(parcelaPagar({ buildingsCosts: sem })).itens.every((i) => i.apropriacoes.length === 0)).toBe(true);
    }
  });

  it("cancelamento e substituição quitam a parcela mas não são pagamento", () => {
    const r = parcelaPagarParaLancamentos(
      parcelaPagar({
        balanceAmount: 0,
        payments: [
          { sequencialNumber: 1, operationTypeName: "Pagamento", netAmount: 6000, paymentDate: "2026-03-18" },
          { sequencialNumber: 2, operationTypeName: "Cancelamento", netAmount: 3000, paymentDate: "2026-03-19" },
          { sequencialNumber: 3, operationTypeName: "Permuta de lote", netAmount: 1000, paymentDate: "2026-03-20" },
        ],
      }),
    );
    expect(r.itens.reduce((s, i) => s + i.valorCentavos, 0)).toBe(600_000);
    expect(r.baixasFora).toEqual([
      { tipo: "Cancelamento", conhecida: true, chave: "p2", data: "2026-03-19", valorCentavos: 300_000, partes: [{ obraOrigemId: "101", valorCentavos: 180_000 }, { obraOrigemId: "102", valorCentavos: 120_000 }] },
      { tipo: "Permuta de lote", conhecida: false, chave: "p3", data: "2026-03-20", valorCentavos: 100_000, partes: [{ obraOrigemId: "101", valorCentavos: 60_000 }, { obraOrigemId: "102", valorCentavos: 40_000 }] },
    ]);
  });

  it("um tipo desconhecido passa a contar quando o administrador o inclui na configuração", () => {
    const p = parcelaPagar({ balanceAmount: 0, payments: [{ sequencialNumber: 1, operationTypeName: "Encontro de Contas", netAmount: 10000, paymentDate: "2026-03-18" }] });
    expect(parcelaPagarParaLancamentos(p).itens).toEqual([]);
    const r = parcelaPagarParaLancamentos(p, { valorPagamento: "liquido", tiposBaixaPagos: ["encontro de contas"] });
    expect(r.itens.reduce((s, i) => s + i.valorCentavos, 0)).toBe(1_000_000);
    expect(r.itens[0]).toMatchObject({ tipoBaixa: "Encontro de Contas", movimentaCaixa: true });
  });

  it("baixa sem o nome do tipo conta como pagamento e é sinalizada", () => {
    const r = parcelaPagarParaLancamentos(parcelaPagar({ balanceAmount: 0, payments: [{ sequencialNumber: 1, netAmount: 10000, paymentDate: "2026-03-18" }] }));
    expect(r.itens.reduce((s, i) => s + i.valorCentavos, 0)).toBe(1_000_000);
    expect(r.baixasSemTipo).toBe(1);
  });

  it("baixas sem número (ou com número repetido) não se sobrescrevem", () => {
    const pagamentos = [
      { operationTypeName: "Pagamento", netAmount: 10, paymentDate: "2026-03-18" },
      { operationTypeName: "Pagamento", netAmount: 20, paymentDate: "2026-03-18" },
      { sequencialNumber: 4, operationTypeName: "Pagamento", netAmount: 30, paymentDate: "2026-03-19" },
      { sequencialNumber: 4, operationTypeName: "Pagamento", netAmount: 40, paymentDate: "2026-03-20" },
    ];
    const { itens } = parcelaPagarParaLancamentos(parcelaPagar({ balanceAmount: 0, payments: pagamentos, paymentsCategories: [{ costCenterId: 101, financialCategoryId: "A", financialCategoryRate: 100 }] }));
    expect(itens.map((i) => i.idOrigem.split(":")[2])).toEqual(["p-2026-03-18", "p-2026-03-18.2", "p4", "p4.2"]);
  });

  it("somas repetidas do mesmo centro de custo/plano são agrupadas", () => {
    const { itens } = parcelaPagarParaLancamentos(
      parcelaPagar({
        payments: [],
        balanceAmount: 1000,
        paymentsCategories: [
          { costCenterId: 101, financialCategoryId: "A", financialCategoryName: "A", financialCategoryRate: 30 },
          { costCenterId: 101, financialCategoryId: "A", financialCategoryName: "A", financialCategoryRate: 70 },
        ],
      }),
    );
    expect(itens).toHaveLength(1);
    expect(itens[0]!.valorCentavos).toBe(100_000);
  });

  it("ignora (com aviso) parcela sem apropriação financeira ou sem data", () => {
    const sem = parcelaPagarParaLancamentos(parcelaPagar({ paymentsCategories: [] }));
    expect(sem.itens).toEqual([]);
    expect(sem.avisos[0]).toMatch(/sem apropriação a centro de custo/);

    const semData = parcelaPagarParaLancamentos(parcelaPagar({ billDate: null, issueDate: null, dueDate: null }));
    expect(semData.itens).toEqual([]);
    expect(semData.avisos[0]).toMatch(/sem data/);
  });

  it("competência cai para a emissão e depois para o vencimento", () => {
    expect(parcelaPagarParaLancamentos(parcelaPagar({ billDate: null })).itens[0]!.dataCompetencia).toBe("2026-03-05");
    expect(parcelaPagarParaLancamentos(parcelaPagar({ billDate: null, issueDate: null })).itens[0]!.dataCompetencia).toBe("2026-03-20");
  });

  it("plano financeiro ausente cai numa categoria 'Sem plano financeiro'", () => {
    const { itens } = parcelaPagarParaLancamentos(
      parcelaPagar({ payments: [], paymentsCategories: [{ costCenterId: 101, financialCategoryRate: 100 }] }),
    );
    expect(itens[0]!.categoria).toEqual({ codigo: "SEM-PLANO", nome: "Sem plano financeiro" });
  });

  it("monta contraparte, documento e pista de classificação", () => {
    const { itens } = parcelaPagarParaLancamentos(parcelaPagar({ payments: [{ sequencialNumber: 1, netAmount: 100, paymentDate: "2026-03-18", operationTypeName: "Adiantamento a sócio" }] }));
    const pago = itens.find((i) => i.situacao === "realizado")!;
    expect(pago).toMatchObject({ contraparte: "Cimento Forte Ltda", documento: "NF 1234" });
    expect(pago.pistaClasse).toBe("Materiais de construção Adiantamento a sócio");
  });
});

const parcelaReceber = (extra: Record<string, unknown> = {}) =>
  parcelaReceberSchema.parse({
    billId: 7001,
    installmentId: 8001,
    clientName: "Condomínio Sol",
    documentIdentificationId: "MED",
    documentNumber: "12",
    documentForecast: "N",
    originalAmount: 50000,
    balanceAmount: 20000,
    dueDate: "2026-04-10",
    billDate: "2026-03-31",
    receiptsCategories: [{ costCenterId: 101, financialCategoryId: "1.01", financialCategoryName: "Medições", financialCategoryRate: 100 }],
    receipts: [{ sequencialNumber: 1, operationTypeName: "Recebimento", grossAmount: 30000, netAmount: 29500, paymentDate: "2026-04-05" }],
    ...extra,
  });

describe("parcelaReceberParaLancamentos", () => {
  it("recibo vira receita realizada e saldo vira receita a realizar", () => {
    const { itens } = parcelaReceberParaLancamentos(parcelaReceber());
    expect(itens).toHaveLength(2);
    expect(itens.find((i) => i.situacao === "realizado")).toMatchObject({ tipo: "receita", valorCentavos: 2_950_000, dataLiquidacao: "2026-04-05", contraparte: "Condomínio Sol", obraOrigemId: "101" });
    expect(itens.find((i) => i.situacao === "a_realizar")).toMatchObject({ valorCentavos: 2_000_000, dataVencimento: "2026-04-10", isPrevisao: false });
    expect(itens.map((i) => i.idOrigem)).toEqual(["inc:7001/8001:r1:101:1.01", "inc:7001/8001:saldo:101:1.01"]);
  });

  it("abatimento de adiantamento conta como receita recebida, mas sem entrada de dinheiro", () => {
    const { itens, baixasFora } = parcelaReceberParaLancamentos(
      parcelaReceber({
        balanceAmount: 0,
        receipts: [
          { sequencialNumber: 1, operationTypeName: "Recebimento", netAmount: 40000, paymentDate: "2026-04-05" },
          { sequencialNumber: 2, operationTypeName: "Abatimento de adiantamento", netAmount: 10000, paymentDate: "2026-04-05" },
        ],
      }),
    );
    expect(itens.map((i) => [i.valorCentavos, i.movimentaCaixa, i.tipoBaixa])).toEqual([
      [4_000_000, true, "Recebimento"],
      [1_000_000, false, "Abatimento de adiantamento"],
    ]);
    // Sem a palavra "adiantamento" na pista: senão a receita sairia da margem.
    expect(itens[1]!.pistaClasse).toBe("Medições");
    expect(baixasFora).toEqual([]);
  });

  it("documentForecast = S marca a previsão no saldo", () => {
    const { itens } = parcelaReceberParaLancamentos(parcelaReceber({ documentForecast: "S" }));
    expect(itens.find((i) => i.situacao === "a_realizar")!.isPrevisao).toBe(true);
    expect(itens.find((i) => i.situacao === "realizado")!.isPrevisao).toBe(false);
  });
});

describe("orçamento", () => {
  const item = (extra: Record<string, unknown>) =>
    itemOrcamentoSchema.parse({ buildingId: 101, versionNumber: 2, ...extra });

  const itens = [
    // agrupadores (dão nome às etapas)
    item({ wbsCode: "01", workItemId: null, description: "Serviços preliminares", totalPrice: 999999 }),
    item({ wbsCode: "02", workItemId: null, description: "Fundação", totalPrice: 999999 }),
    item({ wbsCode: "02.01", workItemId: null, description: "Estacas", totalPrice: 999999 }),
    // folhas
    item({ wbsCode: "01.001", workItemId: 1, description: "Canteiro", totalPrice: 1000, pricesByCategory: [{ category: "LABOR", totalPrice: 600 }, { category: "MATERIAL", totalPrice: 400 }] }),
    item({ wbsCode: "02.01.001", workItemId: 2, description: "Estaca", totalPrice: 5000, pricesByCategory: [{ category: "MATERIAL", totalPrice: 3000 }, { category: "EQUIPMENT", totalPrice: 2000 }] }),
    item({ wbsCode: "02.01.002", workItemId: 3, description: "Estaca 2", totalPrice: 1000, pricesByCategory: [{ category: "MATERIAL", totalPrice: 1000 }] }),
    item({ wbsCode: "02.02.001", workItemId: 4, description: "Sem tipo", totalPrice: 700, pricesByCategory: [] }),
    // versão antiga: ignorada
    item({ versionNumber: 1, wbsCode: "01.001", workItemId: 1, totalPrice: 123456, pricesByCategory: [{ category: "MATERIAL", totalPrice: 123456 }] }),
  ];

  it("soma só folhas da versão vigente por etapa × grupo, com nomes das etapas", () => {
    const linhas = orcamentoDosItens(itens);
    const achar = (etapa: string, grupo: string) => linhas.find((l) => l.etapa?.codigo === etapa && l.grupo === grupo);

    expect(achar("01", "mao_obra_direta")).toMatchObject({ valorCentavos: 60_000, versao: 2, obraOrigemId: "101", idOrigem: "bud:101:v2:01:mao_obra_direta" });
    expect(achar("01", "material")!.valorCentavos).toBe(40_000);
    expect(achar("02", "material")!.valorCentavos).toBe(400_000); // 3000 + 1000 de duas folhas
    expect(achar("02", "maquinas_equipamentos")!.valorCentavos).toBe(200_000);
    expect(achar("02", "outros")!.valorCentavos).toBe(70_000); // folha sem tipo de insumo
    expect(achar("01", "material")!.etapa).toEqual({ codigo: "01", nome: "Serviços preliminares" });
    expect(achar("02", "material")!.etapa!.nome).toBe("Fundação");

    // Total = soma das folhas da versão vigente (agrupadores e versão antiga não entram).
    expect(linhas.reduce((s, l) => s + l.valorCentavos, 0)).toBe((1000 + 5000 + 1000 + 700) * 100);
  });

  it("ids estáveis e únicos; objeto de erro da API é ignorado", () => {
    const ids = orcamentoDosItens([...itens, item({ "api-error": "falha no servidor" })]).map((l) => l.idOrigem);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("mapeia os tipos de insumo para grupos de custo", () => {
    expect(grupoDoInsumo("MATERIAL")).toBe("material");
    expect(grupoDoInsumo("material")).toBe("material");
    expect(grupoDoInsumo("EQUIPMENT")).toBe("maquinas_equipamentos");
    expect(grupoDoInsumo("LABOR")).toBe("mao_obra_direta");
    expect(grupoDoInsumo("TRANSPORT_ITEM")).toBe("servicos");
    expect(grupoDoInsumo("QUALQUER_COISA")).toBe("outros");
    expect(grupoDoInsumo(null)).toBe("outros");
  });
});

describe("itens do orçamento", () => {
  const item = (extra: Record<string, unknown>) => itemOrcamentoSchema.parse({ buildingId: 101, versionNumber: 2, buildingUnitId: 1, buildingUnitName: "Torre A", ...extra });

  it("guarda unidade, posição na EDT, medida, quantidade e percentuais, só da versão vigente", () => {
    const linhas = itensDoOrcamento([
      item({ id: 10, wbsCode: "01", workItemId: null, description: "Fundação", totalPrice: 5000 }),
      item({ id: 11, wbsCode: "01.001", workItemId: 900, description: "Estaca", unitOfMeasure: "m", quantity: 120.5, totalPrice: 5000, scheduledPercentComplete: 80, percentComplete: 62.5 }),
      item({ id: 11, versionNumber: 1, wbsCode: "01.001", workItemId: 900, totalPrice: 1 }),
      item({ id: 12, wbsCode: null, workItemId: 901, totalPrice: 1 }), // sem posição: fora
    ]);
    expect(linhas).toEqual([
      { idOrigem: "item:101:v2:1:10", obraOrigemId: "101", versao: 2, unidadeCodigo: "101/1", unidadeNome: "Torre A", itemOrigem: "10", codigo: "01", descricao: "Fundação", agrupador: true, unidadeMedida: null, quantidade: null, valorCentavos: 500_000, planejadoBps: null, medidoBps: null },
      { idOrigem: "item:101:v2:1:11", obraOrigemId: "101", versao: 2, unidadeCodigo: "101/1", unidadeNome: "Torre A", itemOrigem: "11", codigo: "01.001", descricao: "Estaca", agrupador: false, unidadeMedida: "m", quantidade: 120.5, valorCentavos: 500_000, planejadoBps: 8000, medidoBps: 6250 },
    ]);
  });

  it("sem o id do item, a posição na EDT identifica a linha", () => {
    expect(itensDoOrcamento([item({ buildingUnitId: null, wbsCode: "02.001", workItemId: 5, totalPrice: 10 })])[0]).toMatchObject({ idOrigem: "item:101:v2:-:02.001", unidadeCodigo: "", itemOrigem: null });
  });
});

describe("avanço físico", () => {
  const f = (totalPrice: number, plan: number | null, real: number | null) =>
    itemOrcamentoSchema.parse({ buildingId: 1, versionNumber: 1, workItemId: 1, wbsCode: "01.001", totalPrice, scheduledPercentComplete: plan, percentComplete: real });

  it("soma o valor executado dos itens-folha (escala 0–100)", () => {
    // 1000 a 50%/40% e 3000 a 100%/80% → 3500 planejado e 2800 realizado, de 4000
    expect(avancoDaObra([f(1000, 50, 40), f(3000, 100, 80)])).toEqual({ orcadoCentavos: 400_000, planejadoCentavos: 350_000, realizadoCentavos: 280_000 });
  });

  it("item sem ligação com o planejamento conta 0% (denominador é o orçamento todo)", () => {
    expect(avancoDaObra([f(1000, 100, 100), f(1000, null, null)])).toEqual({ orcadoCentavos: 200_000, planejadoCentavos: 100_000, realizadoCentavos: 100_000 });
  });

  it("escala 0–1 e proteção contra passar de 100%", () => {
    expect(avancoDaObra([f(1000, 0.25, 0.1)], "0-1")!.planejadoCentavos).toBe(25_000);
    expect(avancoDaObra([f(1000, 250, 250)], "0-100")!.realizadoCentavos).toBe(100_000);
  });

  it("sem orçamento não há avanço", () => {
    expect(avancoDaObra([])).toBeNull();
  });
});
