import { expect, it } from "vitest";
import { textoDaLeitura } from "./lido";

it("diz quando o ERP foi lido, no horário de Brasília", () => {
  const agora = new Date("2026-12-21T15:00:00Z");
  expect(textoDaLeitura(new Date("2026-12-21T10:40:00Z"), agora)).toBe("Sienge lido hoje, 7h40");
  // 01h30 UTC do dia 21 ainda é dia 20 em Brasília.
  expect(textoDaLeitura(new Date("2026-12-21T01:30:00Z"), agora)).toBe("Sienge lido ontem, 22h30");
  expect(textoDaLeitura(new Date("2026-12-01T13:05:00Z"), agora)).toBe("Sienge lido em 01/12/2026, 10h05");
  expect(textoDaLeitura(null, agora)).toBeNull();
});
