import { describe, expect, it } from "vitest";
import { contratoFake, medicaoFake, pedidoFake, solicitacaoFake } from "@/test/fake-sienge";
import type { CompromissoErp, MedicaoErp } from "../erp/tipos";
import { aditivoSchema, apropriacaoPedidoSchema, contratoSchema, entregaPedidoSchema, itemContratoSchema, itemMedicaoSchema, itemPedidoSchema, itemSolicitacaoSchema, medicaoSchema, pedidoSchema } from "./schemas";
import { type ItemDoPedido, chaveContrato, contratoParaCompromisso, detalheDoContrato, detalheDoPedido, medicaoDoSienge, partesDaChave, pedidoParaCompromisso, solicitacaoDoSienge } from "./suprimentos";

const pedido = (extra: Record<string, unknown> = {}) => pedidoParaCompromisso(pedidoSchema.parse({ ...pedidoFake(1182), ...extra }), "101");
const item = (n: number, quantity: number, netPrice: number, entregas: [string, number, number][], apropriacoes: [number, string, number][] = [[1, "01.001", 100]]): ItemDoPedido => ({
  item: itemPedidoSchema.parse({ itemNumber: n, resourceDescription: `Material ${n}`, quantity, unitPrice: netPrice, netPrice }),
  entregas: entregas.map(([sheduledDate, sheduledQuantity, openQuantity]) => entregaPedidoSchema.parse({ sheduledDate, sheduledQuantity, openQuantity, deliveredQuantity: sheduledQuantity - openQuantity })),
  apropriacoes: apropriacoes.map(([buildingUnitId, costEstimationItemReference, percentage]) => apropriacaoPedidoSchema.parse({ buildingUnitId, costEstimationItemReference, percentage })),
});

describe("pedido de compra", () => {
  it("cabeçalho: número, fornecedor, situação e o título de previsão", () => {
    expect(pedido({ forecastBillId: 41300 })).toMatchObject({ tipo: "pedido", idOrigem: "ped:1182", numero: "PC 1182", fornecedorOrigem: "7", fornecedor: null, situacao: "autorizado", totalCentavos: 100_000, intacto: true, tituloPrevisao: "41300", contrato: null, data: "2026-03-01" });
    expect(pedido({ formattedPurchaseOrderId: "2026/88" }).numero).toBe("2026/88");
    expect(pedido({ directBillingDocumentId: "CT", directBillingContractNumber: "14/2025" }).contrato).toBe("CT/14/2025");
    expect(pedido({ status: "PARTIALLY_DELIVERED", deliveryLate: true })).toMatchObject({ intacto: false, atrasado: true });
  });

  it("situação: reprovado e em inclusão valem mais que a autorização", () => {
    expect([pedido({ authorized: false }), pedido({ disapproved: true }), pedido({ consistent: "IN_INCLUSION" }), pedido({ consistent: "INCONSISTENT" })].map((p) => p.situacao)).toEqual(["a_autorizar", "reprovado", "em_inclusao", "em_inclusao"]);
  });

  it("saldo = o que falta entregar de cada item, na proporção do total do pedido (com frete e desconto)", () => {
    // Itens somam 1.000 + 3.000 = 4.000; o pedido fechou em 4.400 (frete). Falta 25% do 1º e tudo do 2º.
    const p = pedido({ status: "PARTIALLY_DELIVERED", totalAmount: 4400 });
    const d = detalheDoPedido(p, [item(1, 100, 10, [["2026-04-10", 100, 25]]), item(2, 30, 100, [["2026-05-10", 30, 30]], [[1, "02.001", 60], [2, "02.001", 40]])]);
    expect(d).toMatchObject({ saldoConhecido: true, valorCentavos: 440_000, saldoCentavos: 27_500 + 330_000, prazo: "2026-04-10", descricao: "Material 2, Material 1", avisos: [] });
    expect(d.fatias).toEqual([
      { unidadeCodigo: "101/1", unidadeNome: null, itemCodigo: "01.001", saldoCentavos: 27_500 },
      { unidadeCodigo: "101/1", unidadeNome: null, itemCodigo: "02.001", saldoCentavos: 198_000 },
      { unidadeCodigo: "101/2", unidadeNome: null, itemCodigo: "02.001", saldoCentavos: 132_000 },
    ]);
  });

  it("o que não foi programado também falta entregar; saldo cancelado não", () => {
    const parcial = pedido({ status: "PARTIALLY_DELIVERED" });
    // 100 pedidos, 60 programados e entregues: faltam 40.
    expect(detalheDoPedido(parcial, [item(1, 100, 10, [["2026-04-10", 60, 0]])]).saldoCentavos).toBe(40_000);
    // 100 programados, 70 entregues, 30 cancelados (openQuantity zero): não falta nada.
    const cancelado = { ...item(1, 100, 10, []), entregas: [entregaPedidoSchema.parse({ sheduledDate: "2026-04-10", sheduledQuantity: 100, deliveredQuantity: 70, openQuantity: 0 })] };
    expect(detalheDoPedido(parcial, [cancelado])).toMatchObject({ saldoCentavos: 0, fatias: [], prazo: null });
  });

  it("sem programação de entrega: num pedido intacto falta tudo; num parcial conta tudo e avisa", () => {
    expect(detalheDoPedido(pedido(), [item(1, 100, 10, [])])).toMatchObject({ saldoCentavos: 100_000, avisos: [] });
    const parcial = detalheDoPedido(pedido({ status: "PARTIALLY_DELIVERED" }), [item(1, 100, 10, [])]);
    expect(parcial.saldoCentavos).toBe(100_000);
    expect(parcial.avisos).toEqual([expect.stringContaining("PC 1182: 1 item(ns) sem programação de entrega")]);
  });

  it("item sem apropriação fica sem item do orçamento; vários materiais viram um resumo", () => {
    const d = detalheDoPedido(pedido({ totalAmount: 60 }), [item(1, 1, 10, [], []), item(2, 1, 20, [], []), item(3, 1, 30, [], [])]);
    expect(d.descricao).toBe("Material 3, Material 2 e mais 1");
    expect(d.fatias).toEqual([{ unidadeCodigo: "", unidadeNome: null, itemCodigo: "", saldoCentavos: 6000 }]);
  });

  it("sem itens (o ERP não devolveu): o pedido intacto vale inteiro e o parcial fica sem saldo conhecido", () => {
    expect(detalheDoPedido(pedido(), [])).toMatchObject({ saldoConhecido: true, saldoCentavos: 100_000 });
    expect(detalheDoPedido(pedido({ status: "PARTIALLY_DELIVERED" }), [])).toMatchObject({ saldoConhecido: false, saldoCentavos: 0 });
  });
});

describe("contrato e medição", () => {
  const medicao = (n: number, valor: number, extra: Record<string, unknown> = {}) => medicaoDoSienge(medicaoSchema.parse({ documentId: "CT", contractNumber: "14", ...medicaoFake(n, valor, extra) }));
  const bruto = (extra: Parameters<typeof contratoFake>[1] = {}) => contratoFake("14", extra);
  const contrato = (extra: Parameters<typeof contratoFake>[1] = {}, medicoes: MedicaoErp[] = [], aditivos: Record<string, unknown>[] = []): CompromissoErp | null =>
    contratoParaCompromisso(contratoSchema.parse(bruto(extra)), "101", medicoes, aditivos.map((a) => aditivoSchema.parse({ documentId: "CT", contractNumber: "14", ...a })));
  const unidades = (extra: Parameters<typeof contratoFake>[1] = {}) => bruto(extra)._unidades!.map((u) => ({ id: String(u.id), nome: u.name, itens: u.itens.map((i) => itemContratoSchema.parse(i)) }));

  it("a chave aceita número com barra", () => {
    expect(partesDaChave(chaveContrato("CT", "12/2025"))).toEqual({ documentId: "CT", contractNumber: "12/2025" });
  });

  it("cabeçalho do contrato, com aditivos e uma linha por obra", () => {
    expect(contrato({}, [], [{ totalLaborValue: 300, totalMaterialValue: 200 }])).toMatchObject({
      tipo: "contrato", idOrigem: "con:CT/14:101", numero: "CT 14", fornecedorOrigem: "8", fornecedor: "Empreiteira Exemplo", descricao: "Alvenaria", prazo: "2026-12-31", contrato: "CT/14",
      totalCentavos: 500_000, obrasAtendidas: 1, intacto: true, aberto: true, aditivos: 1, aditivosCentavos: 50_000,
    });
  });

  it("não é compromisso: contrato de receita, encerrado, rescindido ou medido por inteiro", () => {
    expect(contrato({ contractType: "CONTRACTED" })).toBeNull();
    for (const status of ["COMPLETED", "RESCINDED", "FULLY_MEASURED"]) expect(contrato({ status }, [medicao(1, 5000)])).toBeNull();
  });

  it("medido por inteiro mas com medição a liberar: só o que foi medido e ainda não virou título", () => {
    const pendente = medicao(2, 1000, { finalized: false, valueToRelease: 1000 });
    const c = contrato({ status: "FULLY_MEASURED", medido: 100 }, [medicao(1, 4000), pendente])!;
    expect(c).toMatchObject({ aberto: false, intacto: false });
    const d = detalheDoContrato(c, unidades({ medido: 100 }), [{ medicao: pendente, itens: [itemMedicaoSchema.parse({ buildingUnitId: 1, measuredLaborValue: 1000, measuredMaterialValue: 0, buildingAppropriations: [{ buildingUnitId: 1, sheetItemId: 900, percentage: 100 }] })] }]);
    expect(d).toMatchObject({ saldoCentavos: 100_000, aLiberarCentavos: 100_000, valorCentavos: 500_000 });
    expect(d.fatias).toEqual([{ unidadeCodigo: "101/1", unidadeNome: "Torre A", itemCodigo: "02.001", saldoCentavos: 100_000 }]);
  });

  it("a liberar: a proporção que falta, sobre o valor cheio (retenções e impostos também são custo)", () => {
    expect(medicao(1, 1000, { finalized: false, netValue: 800, valueToRelease: 400 })).toMatchObject({ valorCentavos: 100_000, aLiberarCentavos: 50_000, finalizada: false });
    expect(medicao(1, 1000, { finalized: false, valueToRelease: null }).aLiberarCentavos).toBe(100_000);
    expect(medicao(1, 1000, { finalized: true, valueToRelease: 400 }).aLiberarCentavos).toBe(0);
    expect(medicao(1, 1000, { statusApproval: "DISAPPROVED", authorized: false }).situacao).toBe("reprovado");
  });

  it("saldo = o que falta medir em cada item, no rateio do orçamento, mais o medido a liberar", () => {
    const pendente = medicao(2, 500, { finalized: false, valueToRelease: 500 });
    const c = contrato({ medido: 30 }, [medicao(1, 1000), pendente])!;
    const d = detalheDoContrato(c, unidades({ medido: 30 }), [{ medicao: pendente, itens: [] }]);
    // 70 m² × 50 = 3.500 a medir + 500 medidos sem título (a medição veio sem itens: fica sem item).
    expect(d).toMatchObject({ saldoConhecido: true, valorCentavos: 500_000, saldoCentavos: 400_000, aLiberarCentavos: 50_000, avisos: [] });
    expect(d.fatias).toEqual([
      { unidadeCodigo: "101/1", unidadeNome: "Torre A", itemCodigo: "02.001", saldoCentavos: 350_000 },
      { unidadeCodigo: "", unidadeNome: null, itemCodigo: "", saldoCentavos: 50_000 },
    ]);
  });

  it("medido além do contratado num item não vira saldo negativo", () => {
    expect(detalheDoContrato(contrato({ medido: 120 }, [medicao(1, 6000)])!, unidades({ medido: 120 }), []).saldoCentavos).toBe(0);
  });

  it("obra que não apropria por item: contratado menos a soma das medições", () => {
    const semRateio = unidades().map((u) => ({ ...u, itens: u.itens.map((i) => ({ ...i, buildingAppropriations: [] })) }));
    const d = detalheDoContrato(contrato({}, [medicao(1, 1200)])!, semRateio, []);
    expect(d.saldoCentavos).toBe(380_000);
    expect(d.fatias).toEqual([{ unidadeCodigo: "101/1", unidadeNome: "Torre A", itemCodigo: "", saldoCentavos: 380_000 }]);
  });

  it("contrato rápido, sem itens: usa o total se for de uma obra só; se atende várias, o saldo não é conhecido", () => {
    expect(detalheDoContrato(contrato({}, [medicao(1, 1200)])!, [], [])).toMatchObject({ saldoConhecido: true, saldoCentavos: 380_000, avisos: [] });
    const varias = detalheDoContrato(contrato({ buildings: [{ buildingId: 101 }, { buildingId: 102 }] })!, [], []);
    expect(varias).toMatchObject({ saldoConhecido: false, saldoCentavos: 0 });
    expect(varias.avisos).toEqual([expect.stringContaining("atende 2 obras")]);
  });

  it("agrupadores da planilha do contrato não somam; diferença grande para o total vira aviso", () => {
    const comGrupo = unidades().map((u) => ({ ...u, itens: [itemContratoSchema.parse({ resourceId: null, workItemId: null, quantity: 1, laborPrice: 5000 }), ...u.itens] }));
    expect(detalheDoContrato(contrato()!, comGrupo, []).saldoCentavos).toBe(500_000);
    expect(detalheDoContrato(contrato({ totalLaborValue: 9000 })!, unidades(), []).avisos).toEqual([expect.stringContaining("difere do valor do contrato no ERP")]);
  });

  it("a assinatura muda quando algo altera o saldo", () => {
    const base = contrato({}, [medicao(1, 1000)])!.assinatura;
    expect(contrato({}, [medicao(1, 1000)])!.assinatura).toBe(base);
    expect(contrato({}, [medicao(1, 1000), medicao(2, 500)])!.assinatura).not.toBe(base);
    expect(contrato({ totalLaborValue: 6000 }, [medicao(1, 1000)])!.assinatura).not.toBe(base);
  });
});

describe("solicitação de compra", () => {
  it("estimativa = preço unitário × quantidade; sem preço, sem estimativa", () => {
    expect(solicitacaoDoSienge(itemSolicitacaoSchema.parse(solicitacaoFake(451)), "101")).toEqual({
      idOrigem: "sol:451/1", obraOrigemId: "101", numero: "451", item: 1, descricao: "Tinta acrílica", quantidade: 20, unidadeMedida: "gl", estimadoCentavos: 181_000, situacao: "autorizado",
    });
    const semPreco = solicitacaoDoSienge(itemSolicitacaoSchema.parse(solicitacaoFake(452, { estimatedPrice: 0, authorized: false, detailDescription: "Branco neve" })), "101");
    expect(semPreco).toMatchObject({ estimadoCentavos: null, situacao: "a_autorizar", descricao: "Tinta acrílica, Branco neve" });
  });
});
