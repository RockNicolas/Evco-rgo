import { describe, expect, it } from "vitest";
import { ContadorChamadas, ErroLimiteDiario } from "./contador";

describe("ContadorChamadas", () => {
  it("conta separado o que é REST e o que é BULK, sem limite por padrão", () => {
    const c = new ContadorChamadas();
    for (let i = 0; i < 500; i++) c.registrar("bulk");
    c.registrar("rest");
    expect([c.bulk, c.rest]).toEqual([500, 1]);
  });

  it("recusa a consulta que passaria do limite do dia, somando o que já foi gasto hoje", () => {
    const c = new ContadorChamadas(10, 8);
    c.registrar("bulk");
    c.registrar("bulk");
    expect(() => c.registrar("bulk")).toThrow(ErroLimiteDiario);
    expect(c.bulk).toBe(2); // a recusada não foi enviada nem contada
    expect(() => c.registrar("rest")).not.toThrow(); // o limite é só do BULK
  });
});
