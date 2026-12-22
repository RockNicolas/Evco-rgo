import { describe, expect, it } from "vitest";
import { PLANOS_API_SIENGE, planoPelosLimites } from "./config";

describe("planoPelosLimites", () => {
  it("reconhece cada pacote pelos seus dois limites", () => {
    for (const p of PLANOS_API_SIENGE) expect(planoPelosLimites(p.rest, p.bulk)).toBe(p.value);
  });

  it("sem nenhum limite não há plano informado", () => {
    expect(planoPelosLimites(null, null)).toBe("sem_limite");
  });

  it("limites que não são de um pacote ficam em 'outro'", () => {
    expect(planoPelosLimites(1_000, 10)).toBe("outro");
    expect(planoPelosLimites(null, 20)).toBe("outro");
  });
});
