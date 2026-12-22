import { expect, test, type Page } from "@playwright/test";
import { ENDERECO } from "./ambiente";
import { E2E } from "./users";

async function entrar(page: Page, email: string, senha: string = E2E.senha) {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(senha);
  await page.getByRole("button", { name: "Entrar" }).click();
}

test.describe("autenticação", () => {
  test("quem não está logado vai para o login, preservando o destino", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard/);
    await expect(page.getByRole("button", { name: "Entrar" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  });

  test("cookie que não vale mais leva ao login e deixa entrar", async ({ page, context }) => {
    await context.addCookies([{ name: "better-auth.session_token", value: "sessao-que-nao-existe.assinatura", url: ENDERECO }]);
    // Com o loop, o goto falhava com ERR_TOO_MANY_REDIRECTS.
    await page.goto("/admin/integracoes");
    await expect(page).toHaveURL(/\/login$/);
    await page.getByLabel("E-mail").fill(E2E.admin.email);
    await page.getByLabel("Senha").fill(E2E.senha);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    // Agora a sessão vale: o login encaminha direto para o painel.
    await page.goto("/login");
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("senha errada mostra mensagem em português e não entra", async ({ page }) => {
    await entrar(page, E2E.admin.email, "senha-errada-123");
    await expect(page.getByRole("alert").filter({ hasText: "E-mail ou senha incorretos" })).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test("validação do formulário (e-mail inválido)", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("E-mail").fill("isso-nao-e-email");
    await page.getByLabel("Senha").fill("x");
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByText("Informe um e-mail válido")).toBeVisible();
  });

  test("a senha pode ser conferida antes de entrar", async ({ page }) => {
    await page.goto("/login");
    const senha = page.getByLabel("Senha");
    await senha.fill("Minha-Senha-1");
    await expect(senha).toHaveAttribute("type", "password");
    await page.getByRole("button", { name: "Mostrar senha" }).click();
    await expect(senha).toHaveAttribute("type", "text");
    await page.getByRole("button", { name: "Ocultar senha" }).click();
    await expect(senha).toHaveAttribute("type", "password");
    await expect(senha).toHaveValue("Minha-Senha-1");
  });

  test("sem internet, avisa e deixa tentar de novo, com a senha escondida", async ({ page }) => {
    await page.route("**/api/auth/sign-in/email", (rota) => rota.abort("internetdisconnected"));
    await page.goto("/login");
    await page.getByLabel("E-mail").fill(E2E.admin.email);
    await page.getByLabel("Senha").fill(E2E.senha);
    await page.getByRole("button", { name: "Mostrar senha" }).click();
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Sem conexão com o EVCO" })).toBeVisible();
    await expect(page.getByLabel("Senha")).toHaveAttribute("type", "password");

    await page.unroute("**/api/auth/sign-in/email");
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test("administrador entra, vê o painel e sai", async ({ page }) => {
    await entrar(page, E2E.admin.email);
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole("heading", { name: "Painel geral" })).toBeVisible();

    await page.getByRole("button", { name: "Menu do usuário" }).click();
    await expect(page.getByRole("menu", { name: "Menu do usuário" }).getByText("Administrador")).toBeVisible();
    await page.getByRole("menuitem", { name: "Sair" }).click();
    await expect(page).toHaveURL(/\/login/);

    // Depois de sair, o painel volta a ser protegido.
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
  });

  test("redireciona para o destino pedido depois do login", async ({ page }) => {
    await page.goto("/login?next=%2Fdashboard");
    await page.getByLabel("E-mail").fill(E2E.admin.email);
    await page.getByLabel("Senha").fill(E2E.senha);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("não aceita redirecionamento para site externo (open redirect)", async ({ page }) => {
    await page.goto("/login?next=https%3A%2F%2Fevil.example.com");
    await page.getByLabel("E-mail").fill(E2E.admin.email);
    await page.getByLabel("Senha").fill(E2E.senha);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL(`${ENDERECO}/dashboard`);
  });
});

test.describe("obras da tela de entrada", () => {
  const emCena = (page: Page) => page.getByRole("group", { name: "Obra do desenho" }).locator("[aria-pressed=true]");
  /** Adianta o tempo da obra em cena, que é a animação da linha embaixo do nome. Devolve quantas achou correndo. */
  const passarOTempo = (page: Page) =>
    page.evaluate(() => {
      const linhas = document.getAnimations().filter((a) => a instanceof CSSAnimation && a.animationName === "obra-em-cena");
      linhas.forEach((a) => a.finish());
      return linhas.length;
    });

  test("passam sozinhas sem mexer no que foi digitado", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("E-mail").fill("maria@exemplo.com");
    for (const obra of ["Edificação", "Saneamento", "Obra pesada", "Edificação"]) {
      await expect(emCena(page)).toHaveText(obra);
      expect(await passarOTempo(page)).toBe(1);
    }
    await expect(page.getByLabel("E-mail")).toHaveValue("maria@exemplo.com");
  });

  test("dá para parar, escolher pelo nome e voltar a passar", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Parar de passar as obras" }).click();
    await page.getByRole("button", { name: "Obra pesada" }).click();
    await expect(emCena(page)).toHaveText("Obra pesada");
    expect(await passarOTempo(page)).toBe(0);

    await page.getByRole("button", { name: "Voltar a passar as obras" }).click();
    expect(await passarOTempo(page)).toBe(1);
    await expect(emCena(page)).toHaveText("Edificação");
  });

  test("ficam paradas para quem pede menos movimento, e ainda dá para escolher", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/login");
    await page.getByRole("button", { name: "Saneamento" }).click();
    await expect(emCena(page)).toHaveText("Saneamento");
    expect(await passarOTempo(page)).toBe(0);
    await expect(page.getByRole("button", { name: "Parar de passar as obras" })).toBeHidden();
  });
});

test.describe("perfis", () => {
  test("empresa vê o painel em modo leitura", async ({ page }) => {
    await entrar(page, E2E.empresaUser.email);
    await expect(page.getByRole("heading", { name: "Painel geral" })).toBeVisible();
    // Em modo leitura: o painel e as obras da própria empresa, sem a administração.
    await expect(page.getByRole("link", { name: new RegExp(E2E.obras.a1.codigo) })).toBeVisible();
    await expect(page.getByRole("link", { name: "Usuários" })).toHaveCount(0);
  });

  test("cliente vê só o que foi liberado", async ({ page }) => {
    await entrar(page, E2E.clienteUser.email);
    await expect(page.getByRole("heading", { name: "Painel geral" })).toBeVisible();
    await expect(page.getByRole("link", { name: new RegExp(E2E.obras.a1.codigo) })).toBeVisible();
    await expect(page.getByRole("link", { name: new RegExp(E2E.obras.a2.codigo) })).toHaveCount(0);
  });

  test("usuário sem vínculo cai na tela de sem acesso", async ({ page }) => {
    await entrar(page, E2E.semVinculo.email);
    await expect(page.getByText("Sem acesso")).toBeVisible();
    await expect(page.getByText("não está vinculado a nenhuma empresa ativa")).toBeVisible();
  });
});

test.describe("segurança", () => {
  test("não existe cadastro público", async ({ request }) => {
    const res = await request.post("/api/auth/sign-up/email", {
      data: { email: "intruso@exemplo.com", password: "Senha-Forte-123", name: "Intruso" },
    });
    expect(res.ok()).toBe(false);
  });

  test("sem cookie, a sessão é nula", async ({ request }) => {
    const res = await request.get("/api/auth/get-session");
    expect(res.ok()).toBe(true);
    expect(await res.json()).toBeNull();
  });
});

test("o visual fica fixo: menu escuro, conteúdo claro, sem troca de tema", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await entrar(page, E2E.admin.email);
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByRole("button", { name: "Alternar tema claro/escuro" })).toHaveCount(0);
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await expect(page.locator("[data-sidebar='sidebar']").first()).toHaveCSS("background-color", "rgb(27, 42, 65)");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(255, 255, 255)");
});

test("health check responde com o banco no ar", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ status: "ok", db: "up" });
});
