# EVCO — resultado por obra

Sistema web que une financeiro e custos de obras, com dashboards e gráficos para a diretoria.
Dados vêm de ERPs (Sienge, UAU) e de planilhas em modelo padrão.

Stack: Next.js 16 (App Router) · React 19 · TypeScript · PostgreSQL + Drizzle · Tailwind 4 + shadcn/ui · pg-boss · Vitest + Playwright.

## Requisitos

- Node.js 22+
- pnpm (`npm install -g pnpm`)
- Um Postgres 17+ em **UTF8**: o projeto usa o [Neon](https://neon.tech) (branch `develop` para dev e testes).
  Docker é opcional (ver abaixo).

## Rodando localmente

```bash
pnpm install
cp .env.example .env          # preencha DATABASE_URL com a conexão DIRETA do branch develop do Neon
pnpm db:migrate               # aplica as migrations
pnpm dev                      # http://localhost:3000
```

No Neon, copie a connection string com **"Pooled connection" desligado** (host sem `-pooler`).
O pg-boss e as migrations não funcionam pelo pooler.

### Primeiro acesso: criar o administrador

Não há cadastro público. Na primeira abertura, se ainda não houver administrador, o EVCO pede o **login principal** em `/primeiro-acesso`. Também dá para criar pelo terminal:

```bash
pnpm admin:create --email voce@empresa.com --nome "Seu Nome" --senha "UmaSenhaForte123"
```

Depois entre em `http://localhost:3000/login`. Daí em diante o administrador cria empresas (com o total de licenças de uso), usuários, e puxa as obras do Sienge para marcar as contratadas.
Cada empresa ganha um endereço no domínio do sistema (`http://nome-da-empresa.localhost:3000` no desenvolvimento) e um banco próprio dentro do banco principal. Quem é da empresa entra por esse endereço e só vê o que é dela.
Perfis: **Administrador** (tudo), **Empresa** (leitura das próprias obras) e **Cliente** (leitura das obras liberadas).

### Dados de demonstração (opcional)

```bash
pnpm db:seed             # 3 empresas, 8 obras, ~1.580 lançamentos, orçamento, avanço físico, pedidos, contratos e meses fechados
pnpm db:seed --limpar    # remove os dados de demonstração
```

Logins (senha de todos: `Demo@12345`): `admin@rgo.demo` (administrador), `aurora@rgo.demo` e
`horizonte@rgo.demo` (empresa) e `cliente@rgo.demo` (só 3 obras liberadas).
A obra **AUR-001** imita uma obra lida do Sienge (unidades, itens, apropriação, pedidos, contratos e medições); as outras têm só etapas.
O seed **recusa rodar em banco que tenha empresas reais** — use só no `develop`.

Conferência: abra `http://localhost:3000/api/health` — deve responder `{"status":"ok","db":"up"}`.
A primeira chamada depois de um tempo parado pode demorar alguns segundos (o Neon acorda).

### Postgres local com Docker (opcional)

```bash
docker compose up -d db       # Postgres 17 em localhost:5432
# DATABASE_URL=postgres://rgo:rgo@localhost:5432/rgo
```

Se a porta 5432 estiver ocupada: `DB_PORT=5433 docker compose up -d db` e use `localhost:5433` na URL.

### Worker (sincronização com ERPs)

O pg-boss roda num processo separado do Next. **Sem ele, o botão "Sincronizar agora" só enfileira** (a execução fica "Na fila")
e os agendamentos não disparam:

```bash
pnpm worker          # lê o .env; em produção: pnpm worker:prod com as variáveis do serviço
```

Rode **um** worker por banco. Para o e2e (`pnpm test:e2e`) não precisa de worker, mas pare qualquer outro apontando para o mesmo banco.

### Tudo em contêineres (opcional)

```bash
docker compose --profile app up --build
```

## Importação de planilhas

Administrador: menu **Importações**. Baixe o modelo (`.xlsx` com instruções, listas suspensas e abas `Lancamentos`, `Orcamento` e `AvancoFisico`; ou `.csv` por conjunto), preencha e envie.
O sistema mostra uma **prévia** e os **erros por linha** (aba, linha, coluna, valor informado e motivo) e só grava quando você confirma.

- Aceita `.xlsx` e `.csv` (separador `;` ou `,`, UTF-8 ou Windows-1252). Até 10 MB e 20.000 linhas por conjunto.
- Código da obra, nome da categoria e código da etapa precisam existir (cadastre antes). A importação é por empresa.
- **Reimportar não duplica.** Com a coluna `id_externo`, reenviar uma linha a **atualiza**; sem ela, linhas idênticas são reconhecidas pelo conteúdo.
- Tudo é gravado numa única transação: se algo falhar, nada é alterado.

## Telas

Todos os perfis só leem, e cada um vê apenas as próprias obras. A exceção é o RGO mensal, em que o administrador fecha o mês. Os filtros
ficam na URL, então o link é compartilhável.

- **Painel geral**: orçado, comprometido, pago e resultado previsto de cada obra e do conjunto, com as obras que precisam de atenção.
- **Painel da obra**: o resultado de uma obra em quatro perguntas. Quanto custa (direto, indireto e despesas), em que ponto está
  (previsto × executado × pago), quanto já foi assumido em cada etapa e se o dinheiro dá para os próximos 120 dias.
- **RGO mensal**: como a obra fechou cada mês, comparado com o anterior. Executado, orçado, comprometido, contas pagas e a pagar, recebido, saldo em
  caixa, custo por tipo de insumo, etapas acima do orçado e o comentário da obra.
- **Orçamento**: da etapa ao item, por unidade construtiva, com o percentual de cada um e os documentos que formaram o valor.
- **Suprimentos**: solicitações, pedidos de compra e contratos em aberto. Quanto falta entregar ou medir, em que item do orçamento, e quanto
  disso entra no comprometido.
- **Contas a pagar**: o que vence e quando, separando o que já tem nota do que ainda é previsão.
- **Contas pagas**: o que saiu do caixa em cada mês e, à parte, as baixas que não foram pagamento.
  Nas duas, o alto das colunas ordena e filtra a lista por data, fornecedor, item e valor. Clicar no fornecedor ou no item de uma linha deixa só ele.
- **Análise por período** (botão no Painel geral): receita, custo e margem mês a mês, por competência, por grupo, categoria e etapa.

Como os números são calculados:

- **Comprometido** = pago + a pagar (com nota e previsão) + o que falta entregar dos pedidos e medir dos contratos. Solicitação não soma, nem
  compra ainda sem autorização. A obra que não traz pedidos nem contratos (planilha) mostra só o pago e o a pagar, e a tela avisa.
- **A mesma compra não soma duas vezes.** Um pedido ou contrato pode já ter deixado no contas a pagar um título de previsão ou um
  adiantamento. Esse valor sai do saldo do pedido ou contrato, porque já soma por lá. A tela Suprimentos mostra a conta, linha a linha.
- **Quando não dá para saber, a tela avisa.** Se houver uma previsão do mesmo fornecedor que o Sienge não liga a nenhum pedido ou contrato, o
  EVCO desconta o valor e pede para conferir. Se forem compras diferentes, mude a regra na integração e as duas passam a somar.
- **Pago** segue a data do pagamento e só conta a baixa que tirou dinheiro do caixa. Devolução a sócios e afins aparecem à parte, fora do custo.
- **Custo no fim** = em cada etapa, o maior entre o orçado e o comprometido. O gasto sem etapa só aumenta o total quando não cabe no que falta comprometer.
  A obra concluída custou o que está comprometido; a que está em andamento sem orçamento fica sem previsão.
- **Resultado previsto** = receita da obra − custo no fim. A receita é a contratada (cadastro da obra) ou, sem ela, a recebida mais a receber.
- Nos **totais de várias obras**, o percentual do orçado conta só as que têm orçamento, e o resultado só as que têm orçamento (ou já terminaram) e receita.
  A tela diz quantas ficaram de fora.
- **Direto, indireto ou despesa** vem da etapa; o gasto sem etapa usa o tipo da categoria. Os dois são ajustados nos cadastros.
- **RGO mensal**: enquanto o mês está aberto, os números mudam conforme os dados chegam. No botão **Fechar mês**, o EVCO guarda os números daquele
  dia, e o mês fechado não muda mais: a nota atrasada entra no mês seguinte. Os meses se fecham em ordem, depois que terminam, e só o último
  fechado pode ser reaberto. O que mudou no mês só aparece por inteiro quando o anterior também foi fechado no EVCO.
- A **Análise por período** olha a competência e mostra o **pago e a pagar**, não o comprometido: pedidos e contratos ainda não têm mês, e as
  contas de meses seguintes ficam de fora.

## Exportação (Excel e PDF)

- **Contas a pagar** e **Contas pagas**: Excel (até 20.000 contas) e PDF (até 500).
- **RGO mensal**: Excel e PDF de um mês, aberto ou fechado.
- **Orçamento**: Excel com todas as etapas e todos os itens da obra.
- **Análise por período**: Excel e PDF.
- **Obras → uma obra → Lançamentos**: Excel (até 50.000 linhas).

O arquivo traz os mesmos números e filtros da tela. Cada perfil só exporta o que já enxerga, e toda exportação fica na auditoria (quem, quando
e com que filtros).

## Integração com o Sienge

Menu **Integrações**. Cada integração liga **uma empresa** a **um ERP** (hoje só o Sienge sincroniza; UAU e Lumia ficam cadastráveis,
aguardando a documentação da API). A empresa e o cliente contratado abrem a mesma tela só para consulta: situação, consultas do dia e a leitura
de cada obra que enxergam. Os passos abaixo são do Administrador.

1. **Nova integração**: empresa, subdomínio do Sienge (`minhaempresa` de `minhaempresa.sienge.com.br`), usuário e senha da API
   (criptografados com `ENCRYPTION_KEY`; a senha nunca é exibida de volta) e o **código do indexador de correção** do Sienge.
2. **Testar conexão**: valida as credenciais e ativa a integração. Mudar endereço ou credenciais volta ao estado "Pausada".
3. **Escolher obras**: a janela busca os empreendimentos no Sienge; marque os que a empresa contratou e o EVCO cria as obras que faltam.
   Só obras vinculadas são sincronizadas. Em "Vincular cadastros do ERP a obras já existentes", vários cadastros do Sienge (a obra e os
   centros de custo dela) podem formar **uma** obra do EVCO.
4. **Sincronizar agora** (incremental: reprocessa os últimos meses configurados) ou **Carga histórica** (todo o período).
   A sincronização automática (a cada 6 h, diária, dias úteis) e o webhook são opcionais.

O que entra:

- **Contas a pagar e a receber**, parcela por parcela: baixa = realizado, saldo = a realizar. Cada sincronização consulta por
  **competência, vencimento e pagamento**, para também achar a conta antiga que foi paga agora.
- **Só pagamento conta como pago.** Cancelamento, substituição, abatimento e afins quitam a parcela mas ficam fora do valor pago. Um tipo de
  baixa que o EVCO não conhece também fica fora e aparece no diário da execução; se for pagamento, inclua o nome dele na configuração.
- **Apropriação**: unidade construtiva, item do orçamento e percentual de cada custo. O que foi lançado direto no financeiro, sem item, é
  contado e avisado.
- **Orçamento** (resumo por etapa e grupo, e item por item com quantidade, valor e % medido) e **avanço físico**, uma vez por dia por obra.
- **Pedidos de compra, contratos, medições, aditivos e solicitações** em aberto, uma vez por dia por obra e de novo quando chega nota de compra
  ou de medição. O que foi entregue, medido por inteiro ou cancelado sai da lista. Contrato em que a empresa é a contratada é receita e fica de fora.

**Reexecutar não duplica** e o que sumiu do ERP é removido, depois de conferir o título pelo número e com trava contra exclusão em massa.

**Cota de consultas:** além do limite por minuto (200 REST, 20 BULK), o pacote do Sienge tem um limite **por dia**. Informe o seu em
"Limite de consultas BULK por dia" e, se ele for pequeno, aumente "Meses por consulta". Pedidos e contratos usam a outra cota, "Limite de
consultas REST por dia": a primeira leitura gasta uma consulta por pedido e mais duas por item dele; as seguintes, só o que mudou. Ao atingir
um limite a sincronização para sem erro e a próxima continua de onde parou. A tela da integração mostra em barras quanto de cada limite já foi
usado no dia, e cada sincronização mostra quantas consultas gastou.

**Antes de confiar nos números, valide com a sua conta Sienge** (o mapeamento segue a documentação oficial, mas ainda não foi
conferido com dados reais): se as parcelas já quitadas chegam na consulta por competência; a escala dos percentuais (0–100 ou 0–1) e se o
valor da baixa é líquido ou bruto (ambos ajustáveis na integração); os nomes dos tipos de baixa; impostos retidos; pagamentos lançados direto
em Caixa e Bancos; o significado de `forecastDocument` para "título de previsão"; e os nomes dos eventos de webhook. Compare um mês fechado com
o relatório do Sienge.

Em **pedidos e contratos**, confira antes de tudo se a sua empresa gera **título de previsão** a partir deles: a tela Suprimentos mostra o que
foi descontado por esse motivo e o que ficou em dúvida. Confira também se o usuário da API tem acesso a pedidos, contratos, medições e
solicitações; se o valor do contrato no Sienge já inclui os aditivos (o diário avisa quando a soma dos itens não bate com ele); e se o
adiantamento aparece como baixa "Adiantamento" ou num plano financeiro com esse nome. No faturamento direto, o material já entregue só sai do
saldo do contrato quando é descontado na medição: até lá, pode somar nos dois.

**Webhook (opcional):** o botão **Webhook** da integração mostra a URL e gera um segredo (exibido uma única vez; guardamos só o hash). O ERP deve
chamar `POST /api/webhooks/sienge/<id>` com `Authorization: Bearer <segredo>`. O corpo é ignorado: o aviso só dispara uma sincronização
incremental (no máximo uma por minuto por integração), que só relê pedidos e contratos no mesmo dia se chegou nota de compra ou de medição. A
URL precisa ser pública: em desenvolvimento use um túnel.

## Scripts

| Comando | O que faz |
|---|---|
| `pnpm dev` / `build` / `start` | Next.js |
| `pnpm check` | lint + typecheck + todos os testes (unitários e de integração) |
| `pnpm lint` / `typecheck` / `test` | etapas isoladas |
| `pnpm test:unit` / `test:int` | só unitários (sem banco) / só integração (precisa do banco) |
| `pnpm admin:create` | cria ou promove um administrador |
| `pnpm db:seed` | dados de demonstração (`--limpar` remove) |
| `pnpm test:e2e` | Playwright (usa o banco do `.env`) |
| `pnpm db:generate` / `db:migrate` / `db:studio` | Drizzle Kit (o `db:migrate` é um executor próprio que mostra o erro real) |
| `pnpm worker` | worker pg-boss |

Os testes de integração e o e2e usam o banco do `.env` (branch `develop`): rodam as migrations e criam dados de teste com ids próprios.
Na primeira execução do e2e: `pnpm exec playwright install chromium`. Se a porta 3000 estiver ocupada por outro programa, escolha outra:
`$env:E2E_PORT = "3200"; pnpm test:e2e` (PowerShell).

## Estrutura

```
src/app/           rotas (App Router) e route handlers
src/features/      módulos de negócio (empresas, obras, usuários, etapas, orçamento, lançamentos, ...)
src/server/        env, banco (Drizzle), auth e fila — só servidor
src/components/    ui/ (shadcn), layout/ e painel/ (blocos, colunas e filtros das telas)
src/lib/           utilitários puros (moeda, datas pt-BR)
worker/            processo pg-boss
drizzle/           migrations
e2e/               testes Playwright
```

Convenções do projeto em [CLAUDE.md](CLAUDE.md).

## Windows + OneDrive

Se o projeto estiver numa pasta sincronizada pelo OneDrive, exclua `node_modules` e `.next` da sincronização
(ou mova o projeto para fora do OneDrive): são milhares de arquivos que o OneDrive tenta enviar.
