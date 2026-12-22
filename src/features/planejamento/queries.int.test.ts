import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb, getPool } from "@/server/db/client";
import { avancoFisico, orcamentoItem } from "@/server/db/schema";
import { createTenantFixture, type TenantFixture } from "@/test/fixtures";
import { carregarPlanejamento, filtrosPlanejamentoSchema } from "./queries";

const HOJE = "2026-12-21";
let fx: TenantFixture;

beforeAll(async () => {
  fx = await createTenantFixture();
  const base = { empresaId: fx.ids.empresaA, obraId: fx.obraId["A-1"] };
  await getDb().insert(avancoFisico).values([
    { ...base, competencia: "2026-11-01", tipo: "planejado", versao: 0, pctMesBps: 5000, pctAcumBps: 5000 },
    { ...base, competencia: "2026-11-01", tipo: "planejado", versao: 2, pctMesBps: 4200, pctAcumBps: 4200 },
    { ...base, competencia: "2026-11-01", tipo: "realizado", pctMesBps: 4000, pctAcumBps: 4000 },
  ]);
  await getDb().insert(orcamentoItem).values([
    { ...base, codigo: "01", descricao: "Fundação", agrupador: true, valorOrcadoCentavos: 0 },
    { ...base, codigo: "01.001", valorOrcadoCentavos: 100_00, planejadoBps: 8000, medidoBps: 6000 },
  ]);
});

afterAll(async () => {
  await fx?.cleanup();
  await getPool().end();
});

const abrir = (quem: keyof TenantFixture["ctx"], filtros: Record<string, string> = {}) =>
  carregarPlanejamento(fx.ctx[quem], filtrosPlanejamentoSchema.parse({ obra: fx.obraId["A-1"], ...filtros }), HOJE);

describe("carregarPlanejamento", () => {
  it("compara com a versão mais antiga, ou com a pedida", async () => {
    const { dados } = await abrir("empresaA");
    expect(dados).toMatchObject({ versao: 0, versoes: [0, 2], fisico: { mes: "2026-11", executado: 4000, previsto: 5000 } });
    expect(dados!.etapas).toEqual([{ codigo: "1", nome: "Fundação", previsto: 8000, executado: 6000 }]);
    expect((await abrir("empresaA", { versao: "2" })).dados!.fisico!.previsto).toBe(4200);
  });

  it("outra empresa e usuário sem vínculo não veem a obra", async () => {
    for (const quem of ["empresaB", "semVinculo"] as const) expect((await abrir(quem)).dados, quem).toBeNull();
  });
});
