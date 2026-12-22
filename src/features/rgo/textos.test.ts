import { describe, expect, it } from "vitest";
import { rgoExemplo } from "@/test/rgo-exemplo";
import { type LinhaDoQuadro, quadroFinanceiro } from "./calculos";
import { nomeDoMes, observacoesDoRgo, semEtapaAcima, situacaoDoRgo, textoDaMudanca, textoDoExcesso, textoDoValor, unidadeDoRgo } from "./textos";

const linha = (l: Partial<LinhaDoQuadro>): LinhaDoQuadro => ({ chave: "x", rotulo: "X", tipo: "dinheiro", anterior: null, atual: null, noMes: null, ...l });
const HOJE = "2026-12-22";

it("nomeDoMes tem inicial maiúscula", () => {
  expect([nomeDoMes("2026-03"), nomeDoMes("2026-11")]).toEqual(["Março", "Novembro"]);
});

describe("unidadeDoRgo", () => {
  it("mostra sempre reais com centavos", () => {
    expect(unidadeDoRgo().rotulo).toBe("R$");
  });

  it("escreve o valor cheio, e o que não existe vira traço", () => {
    const reais = unidadeDoRgo();
    expect(textoDoValor(linha({}), 5_470_656_81, reais)).toBe("5.470.656,81");
    expect(textoDoValor(linha({ tipo: "pct" }), 6307, reais)).toBe("63,1%");
    expect(textoDoValor(linha({}), null, reais)).toBe("-");
  });
});

it("textoDaMudanca põe o sinal, e o zero não ganha nenhum", () => {
  const reais = unidadeDoRgo();
  const mudou = (noMes: number | null, tipo: LinhaDoQuadro["tipo"] = "dinheiro") => textoDaMudanca(linha({ tipo, noMes }), reais);
  expect([mudou(944_857_36), mudou(-146_782_16), mudou(0), mudou(400_00), mudou(null)]).toEqual(["+944.857,36", "-146.782,16", "0,00", "+400,00", "-"]);
  expect([mudou(457, "pct"), mudou(-50, "pct"), mudou(0, "pct"), mudou(4, "pct")]).toEqual(["+4,6 pontos", "-0,5 pontos", "0,0 pontos", "0,0 pontos"]);
});

describe("acima do orçado", () => {
  it("escreve quanto passou e quanto isso é do orçado da etapa", () => {
    expect(textoDoExcesso({ excesso: 236_009_83, orcado: 1_742_233_00 }).replace(/\s/g, " ")).toBe("R$ 236.009,83, 13,6%");
    expect(textoDoExcesso({ excesso: 236_009_83, orcado: 0 }).replace(/\s/g, " ")).toBe("R$ 236.009,83");
  });

  it("sem etapa estourada, não diz que está tudo dentro se o total passou", () => {
    const { foto } = rgoExemplo();
    const etapa = { ...foto.etapas[1]!, orcado: 100_00, pago: 60_00, aPagar: 0, previsao: 0, pedidos: 0 };
    const semEtapa = { ...etapa, etapaId: null, codigo: null, nome: "Sem etapa do orçamento", orcado: 0, pago: 70_00 };
    expect(semEtapaAcima({ ...foto, etapas: [etapa] })).toBe("Nenhuma etapa passou do orçado.");
    expect(semEtapaAcima({ ...foto, etapas: [etapa, semEtapa] })).toMatch(/o excesso vem de custos sem etapa/);
    expect(semEtapaAcima({ ...foto, etapas: [semEtapa] })).toMatch(/ainda não tem orçamento/);
  });
});

describe("situacaoDoRgo", () => {
  it("diz se o mês está fechado, aberto ou em andamento, sempre com a data", () => {
    const r = rgoExemplo();
    expect(situacaoDoRgo(r, HOJE)).toBe("Fechado em 04/12/2026 por Marina Alves. Sienge lido em 04/12/2026, 7h40.");
    expect(situacaoDoRgo({ ...r, fechamento: null }, HOJE)).toMatch(/^Mês aberto: os números mudam até alguém fechar\. /);
    expect(situacaoDoRgo({ mes: "2026-12", fechamento: null, foto: { ...r.foto, ate: HOJE, erpLidoEm: null } }, HOJE)).toBe("Mês em andamento: posição de 22/12/2026.");
  });
});

describe("observacoesDoRgo", () => {
  it("mês fechado: explica o comprometido e que os números não mudam", () => {
    expect(observacoesDoRgo(rgoExemplo())).toEqual([expect.stringMatching(/^Comprometido é .* pedidos e contratos\.$/), expect.stringMatching(/^Mês fechado não muda/)]);
  });

  it("fechamento antigo, sem o retrato: avisa o que não estava guardado", () => {
    const r = rgoExemplo();
    const foto = { ...r.foto };
    delete foto.obra;
    delete foto.receita;
    delete foto.apropriacao;
    delete foto.suprimentos;
    expect(observacoesDoRgo({ ...r, foto })[0]).toMatch(/anterior ao retrato da obra/);
  });

  it("mês aberto: avisa o que ficou para o seguinte e o que não dá para comparar", () => {
    const r = rgoExemplo({ fechamento: null, depois: 157_323_25 });
    const frases = observacoesDoRgo({ ...r, anterior: { ...r.anterior!, fechado: false }, foto: { ...r.foto, comPedidos: false, suprimentos: null } });
    expect(frases[0]!.replace(/\s/g, " ")).toBe("R$ 157.323,25 com data depois de 30/11/2026 ficaram de fora: entram no mês seguinte.");
    expect(frases[1]).toMatch(/^Outubro não foi fechado no EVCO/);
    expect(frases[2]).toMatch(/Esta obra não traz pedidos nem contratos/);
    expect(frases[3]).toMatch(/^Quando o mês é fechado/);
    expect(observacoesDoRgo({ ...r, anterior: { ...r.anterior!, fechado: false } }).some((f) => /leitura de hoje/.test(f))).toBe(true);
  });
});

it("o exemplo fecha: saldo = recebido menos pago", () => {
  const r = rgoExemplo();
  expect(quadroFinanceiro(r.foto, r.anterior).at(-1)).toMatchObject({ chave: "saldo", anterior: 500_000_00, atual: 400_000_00, noMes: -100_000_00 });
});
