import { expect, it } from "vitest";
import { oQueEhComprometido, textoDaLeitura } from "./lido";

it("diz quando o ERP foi lido, no horário de Brasília", () => {
  const agora = new Date("2026-12-21T15:00:00Z");
  expect(textoDaLeitura(new Date("2026-12-21T10:40:00Z"), agora)).toBe("Sienge lido hoje, 7h40");
  // 01h30 UTC do dia 21 ainda é dia 20 em Brasília.
  expect(textoDaLeitura(new Date("2026-12-21T01:30:00Z"), agora)).toBe("Sienge lido ontem, 22h30");
  expect(textoDaLeitura(new Date("2026-12-01T13:05:00Z"), agora)).toBe("Sienge lido em 01/12/2026, 10h05");
  expect(textoDaLeitura(null, agora)).toBeNull();
  // Num arquivo, "hoje" deixa de ser verdade no dia seguinte.
  expect(textoDaLeitura(new Date(), null)).toMatch(/^Sienge lido em \d{2}\/\d{2}\/\d{4}, /);
});

it("explica o comprometido e avisa quando falta a parte dos pedidos e contratos", () => {
  const lida = { suprimentosLidoEm: new Date() };
  const nao = { suprimentosLidoEm: null };
  expect(oQueEhComprometido([lida, lida])).toMatch(/dos pedidos e contratos\.$/);
  expect(oQueEhComprometido([lida, nao])).toMatch(/1 obra não traz pedidos nem contratos: nela, é só o pago e o a pagar\.$/);
  expect(oQueEhComprometido([lida, nao, nao])).toMatch(/2 obras não trazem pedidos nem contratos: nelas/);
  expect([oQueEhComprometido([nao]), oQueEhComprometido([nao, nao])]).toEqual([
    "Comprometido é o que já foi pago mais o que está a pagar. Esta obra não traz pedidos nem contratos.",
    "Comprometido é o que já foi pago mais o que está a pagar. Estas obras não trazem pedidos nem contratos.",
  ]);
});
