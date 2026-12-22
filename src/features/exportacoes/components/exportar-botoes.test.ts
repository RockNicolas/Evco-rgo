import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ExportarBotoes } from "./exportar-botoes";

const html = (total: number) => renderToStaticMarkup(ExportarBotoes({ rota: "/api/exportacoes/contas-pagas", params: { obra: "o1", q: undefined, mes: "2026-12" }, total, limites: { xlsx: 20_000, pdf: 500 } }));

describe("ExportarBotoes", () => {
  it("leva os filtros da tela na URL, sem os vazios", () => {
    expect(html(500)).toContain('href="/api/exportacoes/contas-pagas?obra=o1&amp;mes=2026-12&amp;formato=pdf"');
    expect(html(500)).toContain('href="/api/exportacoes/contas-pagas?obra=o1&amp;mes=2026-12&amp;formato=xlsx"');
  });

  it("acima do limite de um formato, o botão dele avisa em vez de deixar o download falhar", () => {
    expect(html(501)).not.toContain("formato=pdf");
    expect(html(501)).toContain("PDF: até 500 linhas");
    expect(html(501)).toContain("formato=xlsx");
    expect(html(20_001)).toContain("Excel: até 20.000 linhas");
  });
});
