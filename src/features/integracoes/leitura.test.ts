import { describe, expect, it } from "vitest";
import { type ObraVinculada, agruparParecidas, emAndamento, leituraDaObra, oQueVeio } from "./leitura";

const AGORA = new Date("2026-12-22T21:00:00Z"); // 18h em Brasília
const TUDO = { sincronizarOrcamento: true, sincronizarAvanco: true, sincronizarSuprimentos: true };
const HOJE = "2026-12-22T19:48:23.857Z"; // 16h48

const obra = (e: Partial<ObraVinculada> = {}): ObraVinculada => ({
  id: "o1", codigo: "59", nome: "CT Rede", origens: ["59"], contasEm: HOJE, planejamentoEm: HOJE, suprimentosEm: "2026-12-22T19:49:20.922Z", lancamentos: 0, compras: 0, itens: 0, ...e,
});

describe("leitura de cada obra", () => {
  it("tudo lido: vale a hora da parte que terminou por último", () => {
    expect(leituraDaObra(obra(), TUDO, AGORA)).toEqual({ pendente: false, texto: "Lida hoje, 16h49", detalhe: null });
    expect(leituraDaObra(obra(), TUDO, new Date("2027-01-05T12:00:00Z")).texto).toBe("Lida em 22/12/2026, 16h49");
  });

  it("a cota acabou antes do orçamento: diz o que falta e de quando é o resto", () => {
    expect(leituraDaObra(obra({ planejamentoEm: null }), TUDO, AGORA)).toEqual({
      pendente: true,
      texto: "Falta ler orçamento e avanço físico",
      detalhe: "O resto foi lido hoje, 16h49",
    });
    expect(leituraDaObra(obra({ planejamentoEm: null, suprimentosEm: null }), TUDO, AGORA).texto).toBe("Falta ler orçamento e avanço físico, pedidos e contratos");
  });

  it("o que a integração não lê não vira pendência", () => {
    const semNada = obra({ planejamentoEm: null, suprimentosEm: null });
    expect(leituraDaObra(semNada, { sincronizarOrcamento: false, sincronizarAvanco: false, sincronizarSuprimentos: false }, AGORA)).toEqual({ pendente: false, texto: "Lida hoje, 16h48", detalhe: null });
    expect(leituraDaObra(semNada, { ...TUDO, sincronizarAvanco: false, sincronizarSuprimentos: false }, AGORA).texto).toBe("Falta ler orçamento");
  });

  it("uma parte de outro dia aparece com a data dela, pelo dia de Brasília", () => {
    // 01h30 UTC do dia 22 ainda é dia 21 em Brasília.
    expect(leituraDaObra(obra({ planejamentoEm: "2026-12-22T01:30:00.000Z" }), TUDO, AGORA)).toEqual({
      pendente: false,
      texto: "Lida hoje, 16h49",
      detalhe: "Orçamento e avanço físico de 21/12/2026",
    });
  });

  it("obra recém-vinculada ainda não foi lida", () => {
    const nova = obra({ contasEm: null, planejamentoEm: null, suprimentosEm: null });
    expect(leituraDaObra(nova, TUDO, AGORA)).toEqual({ pendente: true, texto: "Ainda não lida", detalhe: null });
    expect(oQueVeio(nova)).toBeNull();
  });

  it("diz quanto veio, e diz quando não veio nenhum lançamento", () => {
    expect(oQueVeio(obra({ lancamentos: 1563, compras: 15 }))).toBe("1.563 lançamentos, 15 pedidos e contratos em aberto");
    expect(oQueVeio(obra({ itens: 77 }))).toBe("Nenhum lançamento, 77 itens do orçamento");
    expect(oQueVeio(obra({ lancamentos: 1, compras: 1, itens: 1 }))).toBe("1 lançamento, 1 pedido ou contrato em aberto, 1 item do orçamento");
  });
});

it("só a sincronização viva conta como em andamento", () => {
  const ha = (horas: number) => new Date(AGORA.getTime() - horas * 3_600_000).toISOString();
  expect(emAndamento([{ status: "concluida", criadaEm: ha(0) }], AGORA)).toBeNull();
  expect(emAndamento([{ status: "enfileirada", criadaEm: ha(1) }], AGORA)).toBe("enfileirada");
  expect(emAndamento([{ status: "enfileirada", criadaEm: ha(0) }, { status: "executando", criadaEm: ha(1) }], AGORA)).toBe("executando");
  expect(emAndamento([{ status: "executando", criadaEm: ha(4) }], AGORA)).toBeNull();
});

it("junta as mensagens parecidas e escreve as datas em português", () => {
  const contrato = (nome: string, obras: number) => `Obra 59: Contrato ${nome}: atende ${obras} obras e o ERP não informa os itens desta.`;
  expect(
    agruparParecidas([
      "Sincronização incremental: 2026-09-01 a 2027-06-30.",
      contrato("CRH FOLHA-2026", 28),
      contrato("CTL VA/MC-01", 5),
      'Tipo de baixa não reconhecido: "Outros" (10, R$ 146.070,44).',
      'Tipo de baixa não reconhecido: "Devolução" (3, R$ 3.584,89).',
    ]),
  ).toEqual([
    { msg: "Sincronização incremental: 01/09/2026 a 30/06/2027.", parecidas: [] },
    { msg: contrato("CRH FOLHA-2026", 28), parecidas: [contrato("CTL VA/MC-01", 5)] },
    { msg: 'Tipo de baixa não reconhecido: "Outros" (10, R$ 146.070,44).', parecidas: [] },
    { msg: 'Tipo de baixa não reconhecido: "Devolução" (3, R$ 3.584,89).', parecidas: [] },
  ]);
});
