import { describe, expect, it } from "vitest";
import type { RgoDoMes } from "@/features/rgo/queries";
import { rgoExemplo } from "@/test/rgo-exemplo";
import type { MetaRelatorio } from "./meta";
import { texto } from "./pdf-componentes";
import { gerarRgoPdf } from "./rgo-pdf";

const meta: MetaRelatorio = { titulo: "RGO de novembro de 2026", geradoEm: new Date("2026-12-22T15:30:00Z"), usuario: "Ana Admin", filtros: [{ rotulo: "Obra", valor: "Edifício Horizonte (OB-1)" }] };
const gerar = (r: RgoDoMes) => gerarRgoPdf(r, "2026-12-22", meta);

/** Número de páginas lido do dicionário /Pages do próprio PDF. */
function paginas(pdf: Buffer): number {
  const m = /\/Type\s*\/Pages[^>]*?\/Count\s+(\d+)|\/Count\s+(\d+)[^>]*?\/Type\s*\/Pages/.exec(pdf.toString("latin1"));
  return Number(m?.[1] ?? m?.[2] ?? 0);
}

describe("gerarRgoPdf", () => {
  it("cabe em poucas páginas, com comentário", async () => {
    const pdf = await gerar(rgoExemplo());
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(paginas(pdf)).toBeGreaterThanOrEqual(1);
    expect(paginas(pdf)).toBeLessThanOrEqual(2);
  });

  it("muitas etapas estouradas e o maior comentário permitido: continua em outra página", async () => {
    const r = rgoExemplo();
    const etapas = Array.from({ length: 60 }, (_, i) => ({ ...r.foto.etapas[0]!, etapaId: String(i), codigo: String(i).padStart(2, "0"), nome: `Etapa ${i}` }));
    const pdf = await gerar({ ...r, foto: { ...r.foto, etapas }, fechamento: { ...r.fechamento!, comentario: "Texto longo do mês. ".repeat(100) } });
    expect(paginas(pdf)).toBeGreaterThan(1);
  });

  it("primeiro mês, sem comentário, sem medição nem receita: gera do mesmo jeito", async () => {
    const r = rgoExemplo({ anterior: null, fechamento: null });
    const pdf = await gerar({ ...r, foto: { ...r.foto, fisico: null, insumos: [], etapas: [], prazos: { faixas: r.foto.prazos.faixas.map((f) => ({ ...f, comNota: 0, previsao: 0 })), semVencimento: 0 }, caixa: { ...r.foto.caixa, temEntrada: false } } });
    expect(paginas(pdf)).toBeGreaterThanOrEqual(1);
  });

  it("símbolo que a fonte do PDF não tem vira o equivalente ou some, nunca outra letra", () => {
    expect(texto("Fundação → 7º pav. ≥ 48% 👷 “ok” – 30 m²\nR$\u00a01,00")).toBe("Fundação -> 7º pav. >= 48%  “ok” – 30 m²\nR$ 1,00");
    expect(texto("Acácias".normalize("NFD"))).toBe("Acácias"); // acento guardado em separado da letra
  });
});
