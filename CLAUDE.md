@AGENTS.md

# EVCO — resultado por obra

**EVCO** é o sistema; **RGO** (Registro Geral de Obra) é o fechamento mensal que ele entrega. Nomes internos antigos (`rgo_app`, `rgo_enable_rls`, banco, contêiner e pacote `rgo`) continuam: trocá-los quebraria bancos já criados.

Sistema web que une financeiro e custos de obras, com dashboards para a diretoria: custo, receita e margem por obra, por empresa e consolidado. Dados vêm de ERPs (Sienge primeiro, depois UAU) e de planilhas em modelo padrão. Interface e mensagens em **pt-BR**.

## Comandos

```
pnpm dev            # Next em http://localhost:3000 (precisa de DATABASE_URL no .env: branch develop do Neon)
pnpm check          # lint + typecheck + testes unitários — rodar ao fim de cada fase
pnpm test:e2e       # Playwright (sobe o dev server sozinho; precisa do banco; porta 3000 ocupada: E2E_PORT=3200)
pnpm db:generate    # gera migration a partir de src/server/db/schema
pnpm db:migrate     # aplica migrations
pnpm worker         # processo pg-boss (separado do Next)
```

`pnpm typecheck` roda `next typegen` antes do `tsc` (os tipos `LayoutProps`/`PageProps` são gerados).
O Next 16 não tem mais `next lint`: o lint é `eslint` direto.

## Decisões de produto já aprovadas

- **Só Next.js 16** (App Router + Server Actions). Nada de SPA Vite.
- Perfis: **Administrador** (global; único que cria/edita/importa/sincroniza), **Empresa** (somente leitura, só as próprias obras), **Cliente contratado** (somente leitura, só obras vinculadas; pode ter vínculo com mais de uma empresa).
- Empresa = `organization` do Better Auth (com campos extras). Cada empresa tem um endereço no domínio (`{slug}` de `BETTER_AUTH_URL`) e um schema próprio no banco principal (`schema_nome`, criado pelo gatilho em `drizzle/0018_banco_empresa.sql`). No subdomínio, a sessão fica só naquela empresa; a administração continua no domínio do sistema.
- Ordem do que falta: Caixa e Conferência → A realizar (o Planejamento, em `/planejamento`, já existe). O desenho das telas está em `docs/`.
- Trabalho em fases; ao fim de cada uma: `pnpm check` (+ e2e quando houver UI), commit em `develop` e resumo. O usuário autorizou seguir para as fases seguintes sem aguardar aprovação a cada uma (só parar se houver bloqueio real); o merge `develop` → `main` continua dependendo dele.

## Git e ambientes

| Git | Banco (Neon) | Uso |
|---|---|---|
| `main` | branch padrão (produção) | só recebe fase aprovada; **nunca** usado em dev/teste |
| `develop` | branch `develop` | trabalho do dia a dia, migrations de teste, suíte de testes |

- Dev e testes usam **somente** a conexão do branch `develop` (direta, sem `-pooler`).
- A URL de produção vive apenas nas variáveis de ambiente da hospedagem. Nunca em arquivo, commit ou log.
- Migrations: testar primeiro no `develop`; só depois aplicar na produção.
- Fluxo: trabalhar em `develop`; ao aprovar uma fase, merge `develop` → `main`.

## Convenções

**Dinheiro e números**
- Valores em **centavos, inteiro** (`number` no app, `bigint` no Postgres). Nunca float. `src/lib/money.ts` formata/lê pt-BR.
- Percentuais em pontos-base (inteiro), nunca `0.1 + 0.2`.

**Datas**
- Datas de negócio (competência, vencimento, pagamento) são `date` puro, trafegam como `"YYYY-MM-DD"`, sem `Date`/fuso. Instantes (criado_em, auditoria) são `Date`, exibidos em `America/Sao_Paulo`. Ver `src/lib/dates.ts`.

**Organização**
- Código por módulo em `src/features/<modulo>/` (`schema.ts` Zod, `actions.ts` Server Actions, `queries.ts`, `components/`, testes ao lado `*.test.ts`).
- `src/server/` é só servidor (env, db, auth, fila). Nunca importar de componente client.
- Nomes de domínio em português, como no schema (`obra`, `lancamento`, `empresa_id`); infraestrutura em inglês.
- Componentes de UI: shadcn/ui (`src/components/ui`, gerado pelo CLI; `cn` vem do pacote `cn`, do próprio shadcn).

**Multi-tenant (implementado na Fase 2)**
- Consulta de domínio **só** por `withScope(ctx, (tx) => ...)` (`src/server/db/scope.ts`): abre transação, faz `SET LOCAL ROLE rgo_app` e injeta o escopo (`app.*`) lido pelas políticas de RLS. Lint proíbe importar `@/server/db/client` em `app/`, `components/` e `features/` (exceto `auth` e `integracoes`). Também desliga o JIT do Postgres: nas consultas das telas ele gastava mais tempo compilando do que lendo (com 100 mil lançamentos, o Painel geral foi de 2,9 s para 1,3 s).
- Mesmo com RLS, filtre por empresa/obra na consulta: o RLS é a rede de segurança, não a regra de negócio. Nunca confie em `empresa_id` vindo do client.
- **Toda tabela de domínio nova**: `empresa_id` (+ `obra_id` quando houver), FK composta `(obra_id, empresa_id)` → `obra(id, empresa_id)`, e uma migration custom chamando `SELECT rgo_enable_rls(tabela, obra|empresa|admin)` (modos em `drizzle/0002_rls_tenant.sql`). Isso também concede DML ao `rgo_app`. Tabelas de auth (`user`, `account`, `session`...) nunca recebem GRANT ao `rgo_app`.
- **Views materializadas e SQL cru ignoram RLS**: ao agregar (dashboards), filtrar explicitamente por empresa/obra do contexto e ter teste de isolamento.
- Perfis e permissões: `src/features/auth/policies.ts` (`can`, `canAccessEmpresa`, `canAccessObra`). Contexto do usuário: `requireContext()` / `requireAdmin()` (`features/auth/session.ts`). Sem sessão válida → /login; não-admin em área de admin → 404.
- O `proxy.ts` só redireciona pelo cookie; **a barreira real é validar a sessão** em cada página, Server Action e Route Handler. O proxy só manda **para** o /login; quem tira de lá é a própria página, com a sessão conferida (senão um cookie que não vale mais vira loop).
- Sem cadastro público (`disableSignUp`). Usuários são criados pelo Administrador; o primeiro via `pnpm admin:create`.
- Credenciais de ERP: AES-256-GCM, nunca no front nem nos logs.
- Formulários que enviam credenciais usam `method="post"` e ficam desabilitados até a hidratação (`useHydrated`), para nunca vazar senha na URL.

**Padrão de um CRUD (Fase 3)**
- Pasta `src/features/<modulo>/`: `schema.ts` (Zod, usado no formulário **e** no servidor), `service.ts` (regras + `withScope` + auditoria **na mesma transação**; recebe `ctx`, sem `next/headers`, testável), `actions.ts` (`"use server"`, só `adminAction(schema, input, (ctx, data) => service...)`), `components/` (client: `FormDialog` + React Hook Form).
- Server Actions **nunca lançam**: devolvem `ActionResult` (`{ok, data}` | `{ok:false, error, fieldErrors}`). Regras de negócio lançam `ActionError` (mensagem pronta); erros do Postgres viram texto via `friendlyDbError`; o resto vira mensagem genérica + log.
- Toda escrita chama `registrarAuditoria(tx, ctx, ...)` (campos sensíveis são omitidos). Auditoria é append-only.
- Edição/exclusão de lançamento e orçamento só para `origem = manual`; os de planilha/ERP são mantidos pela importação/sincronização.
- Listas grandes: paginação no servidor com filtros na URL (GET, validados por Zod, valores inválidos descartados). Listas pequenas: `DataTable` (TanStack Table v8) no navegador.
- Dados de demonstração: `scripts/seed-data.ts` (puro e determinístico, testado) + `scripts/seed-erp.ts` (a obra AUR-001 imita uma lida do Sienge: unidades, itens, apropriação, baixas, pedidos, contratos e medições; o teste garante que pago + a pagar + pedidos e contratos fecha no contratado, sem sobra nem repetição) + `scripts/seed-rgo.ts` (fecha os meses passados e deixa aberto o último que terminou) + `scripts/seed.ts`.

**Importação de planilhas (Fase 4)**
- `src/features/importacoes/`: `modelo.ts` é a ÚNICA fonte das colunas (gera o modelo .xlsx/.csv, o leitor e as instruções). Pipeline: `ler-arquivo.ts` (xlsx via SheetJS 0.20 do CDN oficial — o pacote `xlsx` do npm está abandonado e vulnerável; exige assinatura ZIP; csv próprio em `csv.ts`) → `linhas.ts` (Zod por linha) → `montar-previa.ts` (puro: resolve obra/categoria/etapa e calcula a chave de idempotência) → `service.ts` (prévia guardada em `importacao.payload`; confirmação em UMA transação com `INSERT ... ON CONFLICT DO UPDATE ... WHERE ... IS DISTINCT FROM`, que devolve inseridos/atualizados/sem mudança).
- Nada vai para as tabelas de negócio antes de confirmar. A confirmação "reserva" a importação (`status previa → processando`) para impedir confirmação dupla.
- Chave de idempotência: `x:<id_externo>` ou `h:<hash do conteúdo>#<ocorrência>`. Orçamento deixa o valor FORA da chave (reimportar com valor novo atualiza); importar versão maior aposenta (`vigente=false`) a anterior.
- Dentro de uma transação (`withScope`), consultas são **sequenciais**: `Promise.all` na mesma `tx` compartilha a conexão (o `pg` 9 vai proibir).
- Upload é um Route Handler (`/api/importacoes`), não Server Action (limite de 1 MB do corpo).

**Integrações com ERP (Fase 5)**
- `src/features/integracoes/`: `erp/tipos.ts` define o contrato `ErpAdapter` (o resto do sistema só conhece ele): `lerLancamentos(tipo, consulta)`, `lerPlanejamento(obra, meses)` e, para as compras, `listarCompromissos(obra)` + `detalharCompromisso(c)`. `erp/registro.ts` escolhe o adaptador (Sienge funcional, UAU esqueleto com `validarEndereco`, Lumia stub). Sienge: `sienge/client.ts` (Basic auth, limitadores REST 200/min e BULK 20/min compartilhados por subdomínio, retry com backoff/jitter, `Retry-After`, 429 pausa o limitador, URL anti-SSRF), `sienge/schemas.ts` (Zod do que o ERP devolve), `sienge/mappers.ts` (puro) e `sienge/baixas.ts` (o que cada tipo de baixa significa).
- **Título + parcela** identificam o documento: no Sienge o número da parcela recomeça a cada título. Id de origem: `out:<título>/<parcela>:<p1|saldo>:<centro de custo>:<categoria>` (`inc:` nas receitas). O número da baixa é o do ERP (`sequencialNumber`) ou a data, nunca a posição na lista.
- **Três consultas por sincronização** (`consultasDaSincronizacao`): competência, vencimento e pagamento. Só a de pagamento acha a conta antiga paga agora; como ela pode trazer só as baixas do período, a varredura dela apaga apenas o saldo e as baixas daquele período.
- **Baixa ≠ pagamento**: `destinoDaBaixa` separa `pago`, `sem_caixa` (receita que quita com adiantamento já recebido: `movimenta_caixa=false`) e `fora` (cancelamento, substituição...). Tipo desconhecido fica fora e vira aviso; o administrador o inclui em `config.tiposBaixaPagos`.
- **Apropriação** (`lancamento_apropriacao`): fatias do lançamento por unidade construtiva e item, soma = valor do lançamento, substituídas a cada leitura; sem linhas = custo sem item ("distorção"). **Itens** (`orcamento_item`): detalhe do orçamento na EDT; agrupadores (`agrupador=true`) nunca entram em somas. O item da apropriação casa com `item_origem` e, na falta, com `codigo`.
- `sync.ts` orquestra uma execução (`sincronizacao` com contadores, consultas gastas e log); a leitura fica em `sincronizacao/` (`lancamentos.ts`, `planejamento.ts`, `suprimentos.ts`, `sessoes.ts`, `contexto.ts`), nesta ordem: as compras dependem das notas (o que reler) e do orçamento (casar os itens). Grava com os MESMOS upserts da importação (idempotentes por `(empresa, origem, integração, id_origem)`) e varre o que sumiu do ERP depois de conferir o título pelo número (`by-bills`), com trava contra exclusão em massa. Falhas do ERP ficam na linha de execução; só erro de infraestrutura vira exceção (o pg-boss marca o job).
- **Cota diária do ERP** (`erp/contador.ts`): são duas, BULK (contas, orçamento, avanço) e REST (pedidos, contratos, medições), cada uma com o seu teto. O limite é do cliente no ERP, então soma as integrações do mesmo endereço. Ao atingir (ou com 429 persistente), a execução termina `concluida_com_erros`, guarda em `escopo` o que já consultou e a próxima do mesmo tipo continua dali. Nada de consulta nova ao ERP sem passar pelo contador. Orçamento e avanço: uma vez por dia por obra, a mais antiga primeiro.
- **Tela da integração** (`/integracoes/[id]`, `obterIntegracao`): a mesma página para todos os perfis; o administrador ganha as ações e quem tem uma integração só cai direto nela. Abrir a tela **nunca** consulta o ERP (a lista de obras só é pedida quando a janela "Escolher obras" abre). As barras REST e BULK saem de `cotasDoDia` (`cota.ts`), a mesma conta que a sincronização usa. O que falta ler de cada obra é decidido em `leitura.ts` (puro). O cliente contratado não recebe o histórico das execuções: as mensagens citam obras que ele não enxerga.
- Vários cadastros do ERP podem formar uma obra do EVCO (nunca o contrário). O avanço físico combinado pesa pelo orçamento de cada um (`avanco.ts`).
- Fila `erp-sync` (pg-boss, política `stately`: no máximo 1 na fila + 1 ativa por integração; rajada de eventos vira uma sincronização). `worker/index.ts` consome e roda `reconciliarAgendamentos` ao subir (cron em UTC). A tela só enfileira (`solicitarSincronizacao`); **sem worker nada executa**.
- Credenciais: `crypto.ts` (AES-256-GCM, AAD `integracao:<id>`, versão de chave no valor). `ENCRYPTION_KEY` não pode ser perdida nem trocada. Credencial reenviada igual à atual não conta como alteração. Mudou endereço/credenciais → integração volta a `pausada` até novo teste.
- Webhook (`/api/webhooks/[erp]/[integracaoId]`): `Authorization: Bearer` comparado por hash em tempo constante; 401 idêntico para id inexistente, ERP errado e segredo errado; corpo nunca é confiado, só dispara sincronização incremental.
- Testes: unitários com o Sienge falso (`src/test/fake-sienge.ts`, servidor HTTP com os formatos dos OpenAPI); integração com Postgres e pg-boss reais (`sync`, `service`, `fila`); e2e contra o Sienge falso (o Playwright liga `ERP_ALLOW_CUSTOM_BASE_URL=true` só para o servidor dele). Nunca testar contra o Sienge real.

**Suprimentos (pedidos, contratos, medições e solicitações; tela `/suprimentos`)**
- Tabelas (`schema/suprimentos.ts`): `compromisso` = pedido ou contrato EM ABERTO numa obra (entregue, medido por inteiro ou cancelado é apagado); `compromisso_apropriacao` = o saldo por unidade e item, e é por ela que as telas somam, então toda compra com saldo tem ao menos uma fatia; `medicao`; `solicitacao_compra` (só aparece, nunca soma).
- **A mesma compra nunca conta duas vezes.** `suprimentos/conta.ts` (puro) diz quanto do saldo entra no comprometido: o que falta entregar ou medir − a previsão que já está no contas a pagar − o adiantamento. Previsão do pedido: o título que o ERP informa (`titulo_previsao`). Previsão do contrato: a do módulo de medições com o número dele ou, sem isso, do mesmo fornecedor. Pedido de faturamento direto já está no saldo do contrato. Sem autorização e sem nada entregue ou medido não soma.
- Previsão do mesmo fornecedor que o ERP não liga a compra nenhuma é **dúvida**: desconta, grava `duvida_centavos` e a tela avisa. O administrador decide em `config.previsoesSemVinculo` (`descobrir`, `descontar`, `somar`). Ainda não se sabe se o cliente gera previsão a partir de pedido e contrato: as duas formas têm teste.
- Adiantamento = baixa "Adiantamento..." ou plano financeiro com "adiantamento" no nome; a baixa "Abatimento de adiantamento" o devolve.
- `recalcularCompromissos(tx, obras)` grava a conta em `conta_centavos` e **roda na mesma transação de toda escrita que mude compromisso, previsão, adiantamento ou a regra da integração** (hoje: lançamento manual, importação, sincronização, edição da integração e vínculos). Escrita nova em `lancamento` tem de chamar.
- Leitura (`sincronizacao/suprimentos.ts`): uma vez por dia por obra, ou de novo quando chega nota de compra ou medição (`modulo_origem`: `AC` = compras, `ME` = contratos e medições). A lista inteira é gravada antes dos detalhes; o detalhe só é relido se a `assinatura` mudou, se chegou nota do fornecedor de um pedido com entrega parcial ou, para esses, a cada 7 dias. A conta acompanha cada gravação, porque a leitura pode cair no meio.
- `obra.suprimentos_lido_em` nulo = a obra não traz pedidos nem contratos, e as telas dizem isso em vez de mostrar zero. Quem mantém é `marcarLeitura`.

**Resultado por obra (Painel geral, Painel da obra, Orçamento, Suprimentos, Contas a pagar, Contas pagas e ficha da obra)**
- `src/features/resultado/base.ts` é a ÚNICA leitura de custo dessas telas: `comBase` monta três tabelas virtuais, `fatia` (custo já dividido pela apropriação), `compra` (saldo dos pedidos e contratos; `valor` é só a parte que não está em `fatia`, então as duas somam sem repetir) e `orcada` (orçamento vigente; os itens do ERP substituem o resumo da mesma obra do ERP). Tela nova usa as três: nunca somar `lancamento` ou `compromisso` por fora, senão o número muda de uma tela para outra. `suprimentos/queries.int.test.ts` confere o mesmo comprometido em todas as telas e na planilha.
- Chave da linha: `i:<unidade>:<EDT sem zeros à esquerda>` (item), `e:<etapa>` (subetapa), `c:<unidade>:<categoria>` (sem item), `p:<unidade>` (pedido ou contrato sem item). Comparar EDT só por `normalizarEdt`/`edtSql`. **Natureza** (direto, indireto, despesa) = a da etapa; sem etapa, a da categoria; pedido e contrato sem etapa são custo direto.
- `resultado/calculos.ts` (puro): `comprometido` = pago + a pagar (com nota e previsão) + pedidos e contratos; a frase que explica isso nas telas e planilhas é uma só, `oQueEhComprometido` (`lido.ts`); `custoNoFim` = o maior entre orçado e comprometido em cada etapa (obra concluída: só o comprometido, em `resultadoPrevisto`); `passouDoOrcado` é a regra única do vermelho (a partir de 100,05%). Aqui "pago" segue a **data do pagamento**; a Análise por período segue a competência, e a tela explica a diferença.
- `src/features/painel/`: `queries.ts` (`lerPosicoes` serve ao Painel geral e ao da obra), `calculos.ts` (resultado previsto, curva, caixa de 120 dias), `analises.ts` (frases de atenção com destino). `src/features/contas/`: `intervaloDoPrazo`, faixas e `baixas.ts` (o que cada baixa sem pagamento significa). Nas listas, o alto das colunas (`colunas.ts`, `filtros-da-lista.tsx`) ordena e filtra só a lista: os totais e o gráfico continuam com tudo. Fornecedor e "Referente a" repetem o parâmetro na URL; a exportação lê a mesma lista (`paramsDaUrl`).
- Obra pedida na URL que o usuário não enxerga = "Obra não encontrada", igual a uma que não existe.
- O que não dá para avaliar não vira número nem alerta: sem orçamento (`custo: null`), sem medição ou sem nenhuma receita lançada (`caixa: null`), a tela diz o que falta em vez de mostrar zero, acusar estouro ou inventar lucro. Nos totais de várias obras, comparar com o orçado só por `somarComOrcado` e somar resultados só por `somarResultados`: a obra incompleta fica de fora e a tela conta quantas são.
- Componentes das telas em `src/components/painel/` (`Bloco`, `Numeros`, `Colunas`, filtros) e `src/components/barra-da-tela.tsx`. Cor tem significado fixo e sai de um mapa só (`FUNDO` e `Marca` em `bloco.tsx`): `--pago`, `--a-pagar`, `--previsao`, `--pedidos`, `--a-comprometer`, `--entra`, `--entra-previsao` e `--alerta` (`globals.css`, claro e escuro). Laranja só para alerta. Os PDFs usam a mesma paleta (`COR` em `pdf-componentes.tsx`).
- Valores aparecem inteiros, com centavos, e nunca quebram no meio: `Numeros` ajusta a letra ao cartão. O espaço entre os blocos de todas as telas é um só e fica em `navegacao-pendente.tsx`. Texto `sr-only` dentro de área com rolagem pede `relative` na área, senão alarga a página.

**RGO mensal (o fechamento do mês; tela `/rgo-mensal`)**
- O mês está **aberto** ou **fechado**. Nunca escrever "congelado": quem lê entende que o mês fica escondido.
- `src/features/rgo/`: `foto.ts` (Zod de tudo o que o mês mostra), `calculos.ts` (puro: da leitura à foto, da foto aos quadros), `meses.ts` (puro: a ordem dos meses), `queries.ts` (`carregarRgo`, a leitura única da tela, do Excel e do PDF), `service.ts` (fechar, reabrir e comentar) e `textos.ts` (frases e números iguais na tela e no PDF).
- `rgo_mensal` tem uma linha por mês FECHADO, com a foto inteira em JSON. O `rgo_app` só pode alterar o comentário: mudar os números exige reabrir, que apaga a linha e deixa a foto na auditoria. Mudar o formato ou o sentido de um campo da foto pede uma `versao` nova, sem deixar de ler a antiga.
- Os meses se fecham em ordem, sem pular e só depois que terminam, e só o último fechado reabre, porque cada RGO se compara com o anterior. O primeiro a fechar é o último mês que terminou: de antes disso o EVCO só sabe o que tem data.
- Mês em andamento = os mesmos números do Painel da obra. Mês terminado e ainda aberto = o que tem data até o último dia dele: pago depois ainda estava a pagar; nota de compra ou medição de depois (`AC`, `ME`) ainda era pedido ou contrato; o resto que chegou depois fica fora e a tela diz quanto (`depois`). Previsão e orçado não têm essa data e valem como estão.
- Mês anterior sem foto: comprometido, orçado, a pagar e pedidos ficam sem comparação, em vez de uma diferença inventada.

**Análise por período (Fase 6; tela `/dashboard/periodo`)**
- `src/features/dashboards/`: `filtros.ts` (Zod da URL; valor inválido é descartado; padrão = 12 meses até o mês de hoje, máximo 60), `periodo.ts` (meses/datas como texto, "hoje" em Brasília), `calculos.ts` e `faixas.ts` (puros e testados: razões em bps, top+"Demais", faixas de vencimento), `queries.ts` (`carregarDashboard`: tudo numa só transação `withScope`, consultas sequenciais).
- Definições (também em `calculos.ts`): só `classe = operacional` entra em custo/receita/margem; incorrido = custo pago; **pago e a pagar** (nunca chamar de comprometido: pedidos e contratos não têm competência e não cabem num período); orçado = orçamento `vigente`; desvio = pago e a pagar − orçado. Período (`de`–`ate`, por competência) vale para KPIs, evolução e distribuições; orçado × pago e a pagar, grupos e avanço são acumulados até o fim de `ate`; vencimentos ignoram o período. Isso é dito na tela: manter coerente ao mudar.
- Isolamento: além do RLS, toda consulta repete `visivelPorObra`/`visivelObra` e aplica empresa/obra da URL (que o usuário não enxerga = nenhuma linha). `queries.int.test.ts` confere números calculados à mão e o isolamento de cada perfil. Agregações novas precisam do mesmo teste.
- Gráficos: shadcn `chart` (Recharts 3) com paleta própria `--chart-1..7` em `globals.css` (claro e escuro). Componentes de gráfico são client e recebem dados prontos da página (server); filtros por GET. Valores em centavos até a borda (`formatBRL`, `formatBRLCompact`). TanStack Query não é usado aqui: a página é server-rendered e os filtros recarregam por URL.
- `compararAvanco` usa como linha de base a MENOR versão planejada (planilha = 0, Sienge = 1).

**Exportação (Fase 7)**
- `src/features/exportacoes/`: `*-xlsx.ts` (ExcelJS), `*-pdf.tsx` (`@react-pdf/renderer`) e `meta.ts` (título, filtros por nome, nome do arquivo). Os arquivos usam os MESMOS dados da tela (`carregarDashboard`, `listarLancamentosParaExportar`, `montarRelatorioDeContas`, `orcamentoParaExportar`, `carregarRgo`), nunca uma consulta própria.
- Download por Route Handler (`/api/exportacoes/{painel,contas-a-pagar,contas-pagas}?formato=xlsx|pdf`, `/api/exportacoes/{orcamento,lancamentos}?obra=...`, `/api/exportacoes/rgo-mensal?formato=xlsx|pdf&obra=...&mes=AAAA-MM`); cada um confere a sessão e `can(ctx, "exportar", "relatorio")`. Limites por arquivo: 50.000 lançamentos, 20.000 contas em Excel e 500 em PDF (acima disso o botão avisa e a rota responde 413 pedindo para refinar os filtros).
- Toda exportação é auditada ANTES de entregar o arquivo (`registrarExportacao`): se o registro falhar, o arquivo não sai. Empresa e cliente só podem inserir em `auditoria` o evento `exportar` (política em `drizzle/0007_auditoria_exportacao.sql`).
- PDF: texto escrito por pessoas passa por `texto()` (a Helvetica troca o símbolo que não conhece por outra letra), e `lineHeight` só vale junto do `fontSize` no mesmo estilo.

**Validação e erros**
- Toda entrada externa (formulário, planilha, webhook, ERP) passa por Zod antes de tocar o banco.
- Variáveis de ambiente só via `getEnv()` (`src/server/env.ts`); novas variáveis entram no schema Zod **e** no `.env.example`.

**Banco**
- Migrations por `drizzle-kit`; nunca editar uma migration já aplicada. Schema em `src/server/db/schema/`.
- Idempotência de importação/sincronização: índice único `(empresa_id, origem, integracao_id, id_origem)` + upsert.
- Dividir valor em partes: sempre `ratear` (`src/lib/rateio.ts`, maior resto), para a soma bater no centavo.

**Testes**
- Unitários com Vitest (`*.test.ts` ao lado do código). E2E com Playwright em `e2e/`, sempre em modo dev: em produção o limite de tentativas de login (3 a cada 10 s) barra a suíte. Endereço e porta vêm de `e2e/ambiente.ts`, nunca escritos no teste.
- Testes de isolamento entre empresas rodam contra Postgres real, não mock (`*.int.test.ts`, projeto `integration` do Vitest; usam ids com prefixo aleatório e limpam só o que criaram). A fila deles é outra (`PGBOSS_SCHEMA=pgboss_teste`, no `vitest.config.mts`): o banco é o mesmo do app, e os testes nunca podem enviar nem apagar jobs na fila dele.

## Ambiente (Windows)

- O pnpm foi instalado por `npm i -g pnpm` (o `corepack enable` exige administrador).
- pnpm 10+ bloqueia scripts de build: dependências que precisam deles entram em `allowBuilds` no `pnpm-workspace.yaml`.
- Projeto dentro do OneDrive: excluir `node_modules` e `.next` da sincronização, ou mover o projeto para fora.
