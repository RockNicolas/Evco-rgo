import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "../src/server/db/client";
import { sincronizacao } from "../src/server/db/schema";
import { entrar, escolher, sufixo } from "./helpers";
import { E2E } from "./users";

const { integracao } = E2E;

test.describe("integrações com ERP: cadastro", () => {
  test("administrador cadastra, edita e exclui uma integração; empresa só consulta", async ({ page, browser }) => {
    const s = sufixo();
    const nome = `E2E Sienge ${s}`;
    await entrar(page, E2E.admin.email);
    await expect(page.getByRole("link", { name: "Integrações" })).toBeVisible();
    await page.goto("/integracoes");

    // Validações antes de enviar.
    await page.getByRole("button", { name: "Nova integração" }).click();
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText("Escolha a empresa")).toBeVisible();
    await expect(page.getByText("Informe um nome")).toBeVisible();
    await expect(page.getByText("Informe o usuário da API")).toBeVisible();
    await expect(page.getByText("Informe a senha da API")).toBeVisible();

    // Em produção o Sienge só aceita o subdomínio (anti-SSRF): uma URL é recusada na tela.
    await escolher(page, "Empresa", E2E.empresa.nome);
    await page.getByLabel("Nome da integração").fill(nome);
    await page.getByLabel("Subdomínio do Sienge").fill("https://exemplo.sienge.com.br");
    await page.getByLabel("Usuário da API").fill("api-usuario");
    await page.getByLabel("Senha da API", { exact: true }).fill("api-senha-secreta");
    await page.getByLabel("Código do indexador de correção").fill("1");
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText(/Informe apenas o subdomínio do Sienge/)).toBeVisible();

    await page.getByLabel("Subdomínio do Sienge").fill(`e2e-${s}`);
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText("Integração criada. Teste a conexão para ativá-la.")).toBeVisible();

    // Entra na lista como "Pausada" (só vira ativa depois de um teste de conexão bem-sucedido).
    const linha = page.getByRole("row", { name: new RegExp(nome) });
    await expect(linha).toBeVisible();
    await expect(linha.getByText("Pausada")).toBeVisible();
    await page.getByRole("link", { name: nome }).first().click();
    await expect(page.getByRole("heading", { name: nome })).toBeVisible();
    await expect(page.getByText("Integração pausada")).toBeVisible();
    await expect(page.getByRole("button", { name: "Sincronizar agora" })).toBeDisabled(); // pausada e sem obras vinculadas

    // A senha nunca volta do servidor: a tela só mostra o usuário mascarado.
    await page.getByRole("button", { name: "Editar", exact: true }).click();
    await expect(page.getByText(/Atual: ap•+\. Deixe em branco para manter\./)).toBeVisible();
    await expect(page.getByLabel("Senha da API", { exact: true })).toHaveValue("");
    await page.getByLabel("Nome da integração").fill(`${nome} editada`);
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText("Integração atualizada.")).toBeVisible();
    await expect(page.getByRole("heading", { name: `${nome} editada` })).toBeVisible();

    // A empresa vê o menu e a consulta, sem cadastrar nem sincronizar.
    const contexto = await browser.newContext();
    const outra = await contexto.newPage();
    await entrar(outra, E2E.empresaUser.email);
    await expect(outra.getByRole("link", { name: "Integrações" })).toBeVisible();
    await outra.goto("/integracoes");
    await expect(outra.getByRole("button", { name: "Nova integração" })).toHaveCount(0);
    if (outra.url().endsWith("/integracoes")) await outra.getByRole("link", { name: "Abrir" }).first().click();
    await expect(outra.getByRole("heading", { name: "Integração com o Sienge" })).toBeVisible();
    await expect(outra.getByRole("heading", { name: /Consultas de hoje/ })).toBeVisible();
    for (const botao of ["Sincronizar agora", "Testar conexão", "Webhook", "Escolher obras", "Carga histórica"]) await expect(outra.getByRole("button", { name: botao }), botao).toHaveCount(0);
    await contexto.close();

    // Exclui (ainda não gravou lançamentos).
    await page.getByRole("button", { name: `Excluir ${nome} editada` }).click();
    await page.getByRole("button", { name: "Excluir", exact: true }).click();
    await expect(page).toHaveURL(/\/integracoes$/);
    await expect(page.getByRole("link", { name: `${nome} editada` })).toHaveCount(0);
  });
});

// Estes testes compartilham a integração criada pelo global-setup (apontando para o Sienge falso),
// então rodam em sequência e cada passo parte do que o anterior deixou.
test.describe.serial("integrações com ERP: operação (contra o Sienge falso)", () => {
  test("testar conexão ativa a integração; só então dá para sincronizar, e antes é preciso vincular obras", async ({ page }) => {
    await entrar(page, E2E.admin.email);
    await page.goto("/integracoes");
    const linha = page.getByRole("row", { name: new RegExp(integracao.nome) });
    await expect(linha.getByText("Pausada")).toBeVisible();
    await linha.getByRole("link", { name: integracao.nome }).click();
    await expect(page.getByRole("heading", { name: integracao.nome })).toBeVisible();
    await expect(page.getByText("Integração pausada")).toBeVisible();
    await expect(page.getByRole("button", { name: "Sincronizar agora" })).toBeDisabled();

    // Quanto do limite do dia já foi usado, nas duas filas de consulta do Sienge.
    await expect(page.getByRole("meter", { name: "Consultas REST usadas hoje" })).toHaveAttribute("aria-valuetext", "118 de 1.000");
    await expect(page.getByText("118 / 1.000")).toBeVisible();
    await expect(page.getByRole("meter", { name: "Consultas BULK usadas hoje" })).toHaveAttribute("aria-valuetext", "12 de 100");

    await page.getByRole("button", { name: "Testar conexão" }).click();
    await expect(page.getByText("Conectado ao Sienge. 2 empreendimento(s) disponível(is) para integração.")).toBeVisible();
    await expect(page.getByText("Integração pausada")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Conectada ao Sienge" })).toBeVisible();
    // Ativa, mas ainda sem obras vinculadas: nada a sincronizar.
    await expect(page.getByRole("button", { name: "Sincronizar agora" })).toBeDisabled();
  });

  test("vincula a obra do ERP a uma obra do EVCO", async ({ page }) => {
    await entrar(page, E2E.admin.email);
    await page.goto(`/integracoes/${integracao.id}`);
    // A lista do ERP só é pedida quando a janela abre.
    await page.getByRole("button", { name: "Escolher obras", exact: true }).click();
    const janela = page.getByRole("dialog", { name: "Escolher obras do Sienge" });
    await expect(janela.getByRole("checkbox", { name: integracao.obraErp.nome })).toBeVisible();
    await expect(janela.getByRole("checkbox", { name: "Empreendimento E2E Cento e Dois" })).toBeVisible();

    await janela.getByText("Vincular cadastros do ERP a obras já existentes").click();
    await janela.locator(`#vinculo-${integracao.obraErp.id}`).click();
    // Só as obras DA EMPRESA da integração são oferecidas (a da outra empresa não).
    await expect(page.getByRole("option", { name: new RegExp(E2E.obras.b1.codigo) })).toHaveCount(0);
    await page.getByRole("option", { name: new RegExp(E2E.obras.a1.codigo) }).click();
    await expect(janela.getByRole("button", { name: "Criar 1 obra no EVCO" })).toBeVisible();

    // Salvou: a janela fecha e a obra já está na ficha.
    await janela.getByRole("button", { name: "Salvar vínculos" }).click();
    await expect(page.getByText("Vínculos salvos.")).toBeVisible();
    await expect(janela).toHaveCount(0);
    await expect(page.getByRole("main").getByRole("link", { name: new RegExp(E2E.obras.a1.nome) })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sincronizar agora" })).toBeEnabled();

    await page.getByRole("button", { name: "Escolher obras", exact: true }).click();
    await expect(janela.getByRole("checkbox", { name: integracao.obraErp.nome })).toBeChecked();
    await expect(janela.getByText("1 obra marcada")).toBeVisible();
  });

  test("sincronizar agora enfileira uma execução e não aceita outra enquanto houver uma na fila", async ({ page }) => {
    await entrar(page, E2E.admin.email);
    await page.goto(`/integracoes/${integracao.id}`);

    await page.getByRole("button", { name: "Sincronizar agora" }).click();
    await expect(page.getByText("Sincronização enfileirada.")).toBeVisible();

    // O worker de desenvolvimento pode terminar a execução antes do segundo clique.
    // Uma linha enfileirada, sem job, segura a recusa sem depender de o worker estar parado.
    const db = getDb();
    const [presa] = await db.insert(sincronizacao).values({ empresaId: E2E.empresa.id, integracaoId: integracao.id, gatilho: "manual", status: "enfileirada" }).returning({ id: sincronizacao.id });
    await page.reload();
    await expect(page.getByText("Na fila").first()).toBeVisible();

    await page.getByRole("button", { name: "Sincronizar agora" }).click();
    await expect(page.getByText(/Já existe uma sincronização desta integração na fila ou em andamento/)).toBeVisible();
    await db.update(sincronizacao).set({ status: "falhou", finalizadaEm: new Date() }).where(eq(sincronizacao.id, presa!.id));
  });

  test("o histórico mostra as execuções com contadores e o log", async ({ page }) => {
    await entrar(page, E2E.admin.email);
    await page.goto(`/integracoes/${integracao.id}`);

    const antiga = page.locator("details", { hasText: "Concluída com problemas" });
    await expect(antiga).toBeVisible();
    await expect(antiga).toContainText("Agendada, durou 1min 15s");
    // Só a mais recente já vem aberta.
    if (!(await antiga.getByText("Registros lidos no ERP").isVisible())) await antiga.locator("summary").first().click();
    const contas = antiga.locator("dl > div");
    await expect(contas).toHaveText(["Registros lidos no ERP12", "Novos ou alterados9", "Sem mudança ou de outras obras2", "Consultas usadas118 REST e 12 BULK"]);
    await antiga.getByText("1 aviso", { exact: true }).click();
    await expect(antiga.getByText("Parcela 77 sem rateio por obra: ignorada (e2e)")).toBeVisible();
  });

  test("webhook: o segredo aparece uma vez, autentica o ERP, e gerar outro invalida o anterior", async ({ page }) => {
    await entrar(page, E2E.admin.email);
    await page.goto(`/integracoes/${integracao.id}`);
    await page.getByRole("button", { name: "Webhook" }).click();
    await expect(page.getByText("Inativo")).toBeVisible();

    const url = await page.locator("#webhook-url").inputValue();
    expect(url).toMatch(new RegExp(`/api/webhooks/sienge/${integracao.id}$`));
    const caminho = `/api/webhooks/sienge/${integracao.id}`;

    await page.getByRole("button", { name: "Gerar segredo" }).click();
    await expect(page.getByText("Copie o segredo agora")).toBeVisible();
    const primeiro = await page.getByLabel("Segredo do webhook").inputValue();
    expect(primeiro.length).toBeGreaterThanOrEqual(32);
    await expect(page.getByText("Ativo", { exact: true })).toBeVisible();

    // Sem segredo ou com segredo errado: 401 igual. Com o certo: aceito.
    expect((await page.request.post(caminho, { data: {} })).status()).toBe(401);
    expect((await page.request.post(caminho, { data: {}, headers: { Authorization: "Bearer errado" } })).status()).toBe(401);
    const aceito = await page.request.post(caminho, { data: { evento: "e2e" }, headers: { Authorization: `Bearer ${primeiro}` } });
    expect(aceito.status()).toBe(202);

    // Novo segredo: o antigo deixa de valer.
    await page.getByRole("button", { name: "Gerar novo segredo" }).click();
    await expect(page.getByLabel("Segredo do webhook")).not.toHaveValue(primeiro);
    const segundo = await page.getByLabel("Segredo do webhook").inputValue();
    expect((await page.request.post(caminho, { data: {}, headers: { Authorization: `Bearer ${primeiro}` } })).status()).toBe(401);
    expect((await page.request.post(caminho, { data: {}, headers: { Authorization: `Bearer ${segundo}` } })).status()).toBe(202);

    // Desativar: nenhum segredo vale mais.
    await page.getByRole("button", { name: "Desativar" }).click();
    await page.getByRole("button", { name: "Desativar", exact: true }).last().click();
    await expect(page.getByText("Webhook desativado.")).toBeVisible();
    await expect(page.getByText("Inativo")).toBeVisible();
    expect((await page.request.post(caminho, { data: {}, headers: { Authorization: `Bearer ${segundo}` } })).status()).toBe(401);
  });
});
