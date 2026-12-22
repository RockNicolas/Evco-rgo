import { type Page, expect, test } from "@playwright/test";
import { adicionarMeses, hojeEmSaoPaulo, mesDe, mesPorExtenso } from "../src/features/dashboards/periodo";
import { baixar, buscarObra, entrar, escolher } from "./helpers";
import { E2E } from "./users";

const { obra, leitor } = E2E.rgo;

/** O mês anterior, o mês e a diferença de uma linha dos quadros do RGO. */
const linha = (page: Page, rotulo: string) => page.getByRole("row", { name: new RegExp(`^${rotulo}`) }).getByRole("cell");

test("RGO mensal: fechar guarda os números, o que chega depois entra no mês seguinte e reabrir desfaz", async ({ page, browser }) => {
  const atual = mesDe(hojeEmSaoPaulo());
  const passado = adicionarMeses(atual, -1);
  const mes = mesPorExtenso(passado);
  const [nome] = mes.split(" ");

  await entrar(page, E2E.admin.email);
  await page.goto("/obras");
  await buscarObra(page, obra.nome);
  const id = (await page.getByRole("link", { name: obra.nome }).first().getAttribute("href"))!.split("/").pop()!;
  const abrir = (m: string, p = page) => p.goto(`/rgo-mensal?obra=${id}&mes=${m}`);

  // Sem nenhum mês fechado, a tela abre no último que terminou.
  await page.goto(`/rgo-mensal?obra=${id}`);
  await expect(page.getByRole("heading", { name: `RGO de ${mes}` })).toBeVisible();
  await expect(page.getByText("Mês aberto: os números mudam até alguém fechar.")).toBeVisible();
  await expect(linha(page, "Orçado")).toHaveText(["-", "100.000,00", "-"]);
  await expect(linha(page, "Comprometido")).toHaveText(["-", "65.000,00", "-"]);
  await expect(linha(page, "Do orçado")).toHaveText(["-", "65,0%", "-"]);
  await expect(linha(page, "Pago do orçado")).toHaveText(["-", "50,0%", "-"]);
  await expect(page.getByRole("heading", { name: "Orçado × comprometido" })).toBeVisible();
  await expect(page.getByLabel("Retrato da obra neste mês")).toBeVisible();
  await expect(linha(page, "Contas pagas")).toHaveText(["20.000,00", "50.000,00", "+30.000,00"]);
  await expect(linha(page, "Recebido")).toHaveText(["50.000,00", "75.000,00", "+25.000,00"]);
  await expect(linha(page, "Saldo em caixa")).toHaveText(["30.000,00", "25.000,00", "-5.000,00"]);
  await expect(page.getByText(/^R\$\s7\.000,00 com data depois de .* ficaram de fora: entram no mês seguinte\.$/)).toBeVisible();

  await page.getByRole("button", { name: `Fechar ${nome}` }).click();
  const fechar = page.getByRole("dialog", { name: `Fechar ${mes}` });
  await expect(fechar).toContainText("A obra ainda não tem medição do que foi executado.");
  await fechar.getByLabel("Comentário da obra (opcional)").fill("Chuva parou a concretagem.");
  await fechar.getByRole("button", { name: "Fechar mês" }).click();
  await expect(page.getByText(`RGO de ${mes} fechado.`)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`mes=${passado}$`));
  await expect(page.getByText(new RegExp(`Fechado em \\d{2}/\\d{2}/\\d{4} por ${E2E.admin.nome}\\.`))).toBeVisible();
  await expect(page.getByText("Chuva parou a concretagem.", { exact: true })).toBeVisible();
  await expect(page.getByText(/pode ser fechado a partir de 01\//)).toBeVisible();

  // Um pagamento do mês fechado que só foi lançado agora.
  await page.goto(`/obras/${id}/lancamentos`);
  await page.getByRole("button", { name: "Novo lançamento" }).click();
  await page.getByLabel("Valor (R$)").fill("4.000,00");
  await page.getByLabel("Competência", { exact: true }).fill(`${passado}-25`);
  await page.getByLabel("Pagamento").fill(`${passado}-27`);
  await escolher(page, "Categoria", "Materiais de construção");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Lançamento criado.")).toBeVisible();

  await abrir(passado);
  await expect(linha(page, "Comprometido")).toHaveText(["-", "65.000,00", "-"]);
  await expect(linha(page, "Contas pagas")).toHaveText(["20.000,00", "50.000,00", "+30.000,00"]);
  await baixar(page, "Excel");
  await baixar(page, "PDF");
  await abrir(atual);
  await expect(page.getByText(/Mês em andamento: posição de /)).toBeVisible();
  await expect(linha(page, "Comprometido")).toHaveText(["65.000,00", "76.000,00", "+11.000,00"]); // a nota de 7.000 e o atrasado de 4.000
  await expect(linha(page, "Contas pagas")).toHaveText(["50.000,00", "54.000,00", "+4.000,00"]);

  // Quem é da empresa consulta e baixa o mês fechado, e só.
  const contexto = await browser.newContext();
  const outra = await contexto.newPage();
  await entrar(outra, leitor.email);
  await abrir(passado, outra);
  await expect(linha(outra, "Comprometido")).toHaveText(["-", "65.000,00", "-"]);
  await expect(outra.getByText("Chuva parou a concretagem.", { exact: true })).toBeVisible();
  await expect(outra.getByRole("button", { name: /^(Fechar|Reabrir|Editar|Escrever) / })).toHaveCount(0);
  await baixar(outra, "PDF");
  await contexto.close();

  await abrir(passado);
  await page.getByRole("button", { name: "Editar comentário" }).click();
  const comentario = page.getByRole("dialog", { name: `Comentário de ${mes}` });
  await comentario.getByLabel("Comentário da obra").fill("Chuva parou a concretagem por uma semana.");
  await comentario.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Comentário salvo.")).toBeVisible();
  await expect(page.getByText("Chuva parou a concretagem por uma semana.", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Reabrir mês" }).click();
  await page.getByRole("alertdialog", { name: `Reabrir ${mes}?` }).getByRole("button", { name: "Reabrir mês" }).click();
  await expect(page.getByText(`RGO de ${mes} reaberto.`)).toBeVisible();
  await expect(page.getByText("Mês aberto: os números mudam até alguém fechar.")).toBeVisible();
  await expect(linha(page, "Comprometido")).toHaveText(["-", "69.000,00", "-"]);
});
