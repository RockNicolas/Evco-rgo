import { type Page, expect, test } from "@playwright/test";
import { baixar, buscarObra, entrar } from "./helpers";
import { E2E } from "./users";

const { painel, compras } = E2E;

/** Um número da faixa do alto da tela, pelo rótulo. */
const numero = (page: Page, rotulo: string) => page.locator("dl[aria-label] > div", { has: page.locator("dt", { hasText: new RegExp(`^${rotulo}$`) }) });
const bloco = (page: Page, titulo: string) => page.locator("section", { has: page.getByRole("heading", { name: titulo }) });

test.describe("do painel geral ao documento", () => {
  test("os mesmos números em todas as telas: painel geral, painel da obra e orçamento", async ({ page }) => {
    await entrar(page, E2E.admin.email);
    await page.goto(`/dashboard?empresa=${painel.id}`);
    await expect(page.getByRole("heading", { name: "Painel geral" })).toBeVisible();
    await expect(numero(page, "Orçado")).toContainText("R$ 10.000,00");
    await expect(numero(page, "Comprometido")).toContainText("42% do orçado"); // 2.500 pagos + 1.700 a pagar
    await expect(numero(page, "Pago")).toContainText("25% do orçado");
    // Receita prevista 11.000 (8.000 recebidos + 3.000 a receber) menos o custo no fim, 10.000.
    await expect(numero(page, "Resultado previsto")).toContainText("9,1% da receita");

    await bloco(page, "Resultado por obra").getByRole("link", { name: painel.obra.nome }).click();
    await expect(page).toHaveURL(/\/painel-da-obra\?obra=[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { name: "Painel da obra" })).toBeVisible();
    for (const pergunta of ["Quanto a obra custa?", "Em que ponto a obra está?", "Quanto já foi assumido?", "O dinheiro dá?"]) {
      await expect(page.getByRole("heading", { name: pergunta })).toBeVisible();
    }
    await expect(page.getByRole("definition").filter({ hasText: "R$ 1.000,00" })).toBeVisible(); // resultado previsto
    await expect(bloco(page, "Quanto já foi assumido?")).toContainText("42%");
    await expect(bloco(page, "Em que ponto a obra está?")).toContainText("Sem medição");

    await page.getByRole("link", { name: "Ver por etapa" }).click();
    await expect(page.getByRole("heading", { name: "Orçamento", exact: true })).toBeVisible();
    const linha = (nome: RegExp) => page.getByRole("row", { name: nome });
    await expect(linha(/^Estrutura/)).toContainText("6.500,00"); // saldo = 10.000 - 3.500
    await expect(linha(/^Estrutura/)).toContainText("35%");
    await expect(linha(/^Sem etapa do orçamento/)).toContainText("Fora do orçamento");
    await expect(linha(/^Total da obra/)).toContainText("42%");
    await baixar(page, "Excel");
  });

  test("suprimentos: o que falta dos pedidos e contratos entra no comprometido uma vez só, igual em todas as telas", async ({ page }) => {
    await entrar(page, E2E.admin.email);
    await page.goto(`/dashboard?empresa=${compras.id}`);
    await expect(numero(page, "Comprometido")).toContainText("83% do orçado"); // 2.000 pagos + 1.300 de previsão + 5.000 em compras
    await bloco(page, "Resultado por obra").getByRole("link", { name: compras.obra.nome }).click();
    await expect(bloco(page, "Quanto já foi assumido?")).toContainText("83%");
    await expect(bloco(page, "Quanto já foi assumido?")).toContainText("Em pedidos e contratos: R$ 5.000,00");

    await page.locator("[data-slot=sidebar]").getByRole("link", { name: "Suprimentos" }).click();
    await expect(page.getByRole("heading", { name: "Suprimentos", exact: true })).toBeVisible();
    await expect(numero(page, "Pedidos a entregar")).toContainText("R$ 3.000,00");
    await expect(numero(page, "Contratos a medir")).toContainText("R$ 4.000,00");
    await expect(numero(page, "Entra no comprometido")).toContainText("R$ 5.000,00");
    await expect(bloco(page, "Quanto disso entra no comprometido").locator("dl > div")).toHaveText([
      "Falta entregar ou medirR$ 7.000,00",
      "Já previsto no contas a pagarR$ 300,00 sem certeza de que é a mesma compra-R$ 1.300,00",
      "Ainda sem autorização-R$ 700,00",
      "Entra no comprometidoR$ 5.000,00",
    ]);
    await expect(page.getByRole("list", { name: "A conferir" })).toContainText("R$ 300,00 podem já estar no contas a pagar");
    await expect(page.getByRole("row", { name: /^PC 11/ })).toContainText("A autorizar, ainda não soma");

    // O pedido que já está previsto no contas a pagar não soma de novo.
    await page.getByRole("link", { name: "PC 10" }).click();
    await expect(page.getByRole("link", { name: "PC 10" })).toHaveAttribute("aria-expanded", "true");
    const pedidos = bloco(page, "Pedidos de compra");
    await expect(pedidos.locator("dl > div", { hasText: "título 500" })).toContainText("-R$ 1.000,00");
    await expect(pedidos.locator("dl > div", { hasText: "Entra no comprometido" })).toContainText("R$ 0,00");

    // Do contrato ao item do orçamento, e de volta.
    await page.getByRole("link", { name: "CT 5" }).click();
    const contratos = bloco(page, "Contratos");
    await expect(contratos.locator("dl > div", { hasText: "Entra no comprometido" })).toContainText("R$ 4.000,00");
    await expect(contratos.getByRole("cell", { name: "Título 399", exact: true })).toBeVisible();
    await contratos.getByRole("link", { name: "Concreto usinado" }).click();
    await expect(page.getByRole("heading", { name: "Orçamento", exact: true })).toBeVisible();
    await expect(page.getByRole("row", { name: /^Total da obra/ })).toContainText("83%");
    await baixar(page, "Excel");
    await page.getByRole("link", { name: /CT 5/ }).click();
    await expect(page).toHaveURL(/\/suprimentos\?obra=[0-9a-f-]{36}&aberto=[0-9a-f-]{36}$/);
    await expect(page.getByRole("link", { name: "CT 5" })).toHaveAttribute("aria-expanded", "true");
  });

  test("contas a pagar: separa nota de previsão, filtra e exporta o que está na tela", async ({ page }) => {
    await entrar(page, E2E.admin.email);
    await page.goto(`/contas-a-pagar?empresa=${painel.id}`);
    await expect(numero(page, "Com nota")).toContainText("R$ 1.000,00");
    await expect(numero(page, "Previsão, sem nota")).toContainText("R$ 700,00");
    await expect(page.getByRole("row", { name: /Aço A Pagar/ })).toContainText("R$ 1.000,00");
    await expect(bloco(page, "Vencidas e próximos 30 dias")).toContainText("1 conta");

    await page.getByLabel("Mostrar").selectOption("todas");
    await expect(page).toHaveURL(/prazo=todas/);
    await expect(page.getByRole("row", { name: /^Total/ })).toContainText("R$ 1.700,00");
    await baixar(page, "Excel");
    await baixar(page, "PDF");

    await page.getByRole("button", { name: "Filtrar por Materiais de construção" }).click();
    await expect(page).toHaveURL(/referente=/);
    await expect(page.getByRole("list", { name: "Filtros da lista" })).toContainText("Materiais de construção");
    await expect(page.getByRole("row", { name: /Aço A Pagar/ })).toBeVisible();
    await expect(page.getByRole("row", { name: /Previsão/ })).toHaveCount(0);
    await page.getByRole("button", { name: "Tirar o filtro de Referente a" }).click();
    await expect(page).not.toHaveURL(/referente=/);

    // Clicar na coluna do gráfico mostra só aquele prazo.
    await page.getByRole("link", { name: /46 a 60 dias/ }).click();
    await expect(page.getByRole("row", { name: /Previsão/ })).toContainText("R$ 700,00");
    await expect(page.getByRole("row", { name: /Aço A Pagar/ })).toHaveCount(0);
  });

  test("contas pagas: o mês atual, com o que saiu do caixa", async ({ page }) => {
    await entrar(page, E2E.admin.email);
    await page.goto(`/contas-pagas?empresa=${painel.id}`);
    await expect(numero(page, "Do orçado")).toContainText("25%");
    await expect(page.getByRole("row", { name: /Cimento Já Pago/ })).toContainText("R$ 2.500,00");
    await expect(page.getByRole("row", { name: /Aço A Pagar/ })).toHaveCount(0); // ainda não foi paga
    await expect(bloco(page, "Fora da soma")).toContainText("Nenhuma neste mês");
    await baixar(page, "PDF");

    await page.getByPlaceholder("Fornecedor, documento ou item").fill("nada com esse nome");
    await page.keyboard.press("Enter");
    await expect(page.getByText(/Nenhum pagamento de .* com esses filtros/)).toBeVisible();

    await page.goto(`/contas-pagas?empresa=${painel.id}`);
    // Nesta empresa o mês tem um fornecedor só: marcar o único nome não recorta a lista. O clique no nome, sim.
    await page.getByRole("button", { name: "Filtrar por Cimento Já Pago" }).click();
    await expect(page).toHaveURL(/fornecedor=/);
    await expect(page.getByRole("list", { name: "Filtros da lista" })).toContainText("Cimento Já Pago");
    await expect(page.getByRole("row", { name: /Cimento Já Pago/ })).toBeVisible();
    await expect(page.getByRole("row", { name: /Aço/ })).toHaveCount(0);

    await page.getByRole("button", { name: "Tirar o filtro de Fornecedor" }).click();
    await expect(page).not.toHaveURL(/fornecedor=/);
    await expect(page.getByRole("list", { name: "Filtros da lista" })).toHaveCount(0);
  });

  test("o menu leva a obra escolhida de uma tela para a outra", async ({ page }) => {
    await entrar(page, E2E.clienteUser.email);
    await bloco(page, "Resultado por obra").getByRole("link", { name: E2E.obras.a1.nome }).click();
    await expect(page.getByRole("heading", { name: "Painel da obra" })).toBeVisible();
    for (const [link, rota] of [["RGO mensal", "rgo-mensal"], ["Planejamento", "planejamento"], ["Suprimentos", "suprimentos"], ["Contas a pagar", "contas-a-pagar"], ["Contas pagas", "contas-pagas"], ["Orçamento", "orcamento"]] as const) {
      await page.locator("[data-slot=sidebar]").getByRole("link", { name: link }).click();
      await expect(page).toHaveURL(new RegExp(`/${rota}\\?obra=[0-9a-f-]{36}$`));
      await expect(page.getByRole("heading", { name: link, exact: true })).toBeVisible();
    }
  });
});

test.describe("quem pode ver o quê", () => {
  const TELAS = ["/dashboard", "/dashboard/periodo", "/painel-da-obra", "/rgo-mensal", "/orcamento", "/planejamento", "/suprimentos", "/contas-a-pagar", "/contas-pagas"];
  const ARQUIVOS = ["/api/exportacoes/painel?formato=pdf", "/api/exportacoes/orcamento", "/api/exportacoes/rgo-mensal?formato=pdf", "/api/exportacoes/contas-a-pagar?formato=pdf", "/api/exportacoes/contas-pagas?formato=xlsx"];

  test("sem login, nenhuma tela abre e nenhum relatório sai", async ({ page, request }) => {
    for (const rota of TELAS) {
      await page.goto(rota);
      await expect(page, rota).toHaveURL(/\/login\?next=/);
    }
    for (const rota of ARQUIVOS) expect((await request.get(rota)).status(), rota).toBe(401);
  });

  test("obra de outra empresa: a tela não abre, o arquivo não sai e nada diz que ela existe", async ({ page, browser }) => {
    const contexto = await browser.newContext();
    const admin = await contexto.newPage();
    await entrar(admin, E2E.admin.email);
    await admin.goto("/obras");
    await buscarObra(admin, E2E.obras.b1.nome);
    const alheia = (await admin.getByRole("link", { name: E2E.obras.b1.nome }).first().getAttribute("href"))!.split("/").pop()!;
    await contexto.close();

    for (const quem of [E2E.empresaUser, E2E.clienteUser]) {
      await page.context().clearCookies();
      await entrar(page, quem.email);
      for (const rota of ["/painel-da-obra", "/rgo-mensal", "/orcamento", "/planejamento", "/suprimentos"]) {
        await page.goto(`${rota}?obra=${alheia}`);
        await expect(page.getByText("Obra não encontrada"), rota).toBeVisible();
      }
      await page.goto(`/contas-a-pagar?obra=${alheia}&prazo=todas`);
      await expect(page.getByText("Nenhuma conta em aberto com esses filtros.")).toBeVisible();
      await expect(page.getByText(E2E.obras.b1.nome)).toHaveCount(0);
      for (const arquivo of ["orcamento?", "rgo-mensal?formato=pdf&mes=2026-01&"]) {
        expect((await page.request.get(`/api/exportacoes/${arquivo}obra=${alheia}`)).status(), arquivo).toBe(404);
      }
    }
  });

  test("parâmetros inválidos na URL não quebram as telas", async ({ page }) => {
    await entrar(page, E2E.admin.email);
    for (const rota of TELAS) {
      const r = await page.goto(`${rota}?obra=nao-e-uuid&empresa=&unidade=&etapa=x&aberta=y&item=z&prazo=nunca&mes=2026-99&pagina=-1&situacao=lixo&aberto=z&pedidos=0&contratos=-1&solicitacoes=x&obra=repetida`);
      expect(r?.status(), rota).toBe(200);
      await expect(page.getByRole("heading", { level: 1 }), rota).toBeVisible();
    }
  });
});
