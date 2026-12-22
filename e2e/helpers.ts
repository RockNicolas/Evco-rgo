import { expect, type Page } from "@playwright/test";
import { E2E } from "./users";

export async function entrar(page: Page, email: string, senha: string = E2E.senha) {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(senha);
  await page.getByRole("button", { name: "Entrar" }).click();
  // O primeiro login depois de subir o `next dev` paga a compilação das rotas: folga generosa.
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 40_000 });
}

/** Escolhe uma opção num Select do shadcn (Radix): abre o combobox pelo rótulo e clica na opção. */
export async function escolher(page: Page, rotulo: string, opcao: string | RegExp) {
  await page.getByRole("combobox", { name: rotulo, exact: true }).click();
  await page.getByRole("option", { name: opcao }).click();
}

/** Baixa o arquivo do link com a sessão da página e confere que veio mesmo uma planilha ou um PDF. */
export async function baixar(page: Page, formato: "Excel" | "PDF") {
  const href = await page.getByRole("group", { name: "Exportar" }).getByRole("link", { name: formato }).getAttribute("href");
  const r = await page.request.get(href!);
  expect(r.status(), href!).toBe(200);
  expect(r.headers()["content-type"]).toContain(formato === "PDF" ? "application/pdf" : "spreadsheetml");
  expect((await r.body()).subarray(0, 4).toString("latin1")).toBe(formato === "PDF" ? "%PDF" : "PK\u0003\u0004");
}

/** Sufixo curto e único por execução, para criar registros sem colidir com execuções anteriores. */
export const sufixo = () => Date.now().toString(36).slice(-6);

/** A lista de obras pagina. A busca deixa a obra pedida na primeira página. */
export async function buscarObra(page: Page, nome: string) {
  await page.getByPlaceholder("Buscar obra...").fill(nome);
}
