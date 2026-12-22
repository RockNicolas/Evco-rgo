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
    const c = new ContadorChamadas({ bulk: { limite: 10, usadasHoje: 8 } });
    c.registrar("bulk");
    c.registrar("bulk");
    expect(() => c.registrar("bulk")).toThrow(ErroLimiteDiario);
    expect(c.bulk).toBe(2); // a recusada não foi enviada nem contada
    expect(() => c.registrar("rest")).not.toThrow(); // o limite é só do BULK
  });

  it("REST e BULK têm limites próprios, e a mensagem diz qual acabou", () => {
    const c = new ContadorChamadas({ rest: { limite: 100, usadasHoje: 99 }, bulk: { limite: 5, usadasHoje: 0 } });
    c.registrar("rest");
    expect(() => c.registrar("rest")).toThrow(/consultas REST atingido: 100/);
    expect(() => c.registrar("bulk")).not.toThrow();
  });
});
