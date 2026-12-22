import { and, eq, inArray, like, notInArray } from "drizzle-orm";
import { criptografar } from "../src/features/integracoes/crypto";
import { upsertUsuarioCredencial } from "../src/server/auth-users";
import { getDb, getPool } from "../src/server/db/client";
import { runMigrations } from "../src/server/db/migrate";
import { CATEGORIAS_PADRAO } from "../src/features/categorias/service";
import { adicionarMeses, hojeEmSaoPaulo, mesDe, somarDias } from "../src/features/dashboards/periodo";
import { marcarLeitura, recalcularCompromissos } from "../src/features/suprimentos/recalcular";
import { auditoria, categoria, compromisso, compromissoApropriacao, etapa, importacao, integracao, lancamento, medicao, member, obra, obraAcesso, orcamento, orcamentoItem, organization, rgoMensal, sincronizacao, solicitacaoCompra, user } from "../src/server/db/schema";
import { CREDENCIAIS_FAKE, empreendimento, iniciarFakeSienge } from "../src/test/fake-sienge";
import { ENDERECO } from "./ambiente";
import { E2E } from "./users";

/** Remove o que execuções anteriores do e2e criaram pela interface (nomes com prefixo E2E). */
async function limparResiduos() {
  const db = getDb();
  const fixas = [E2E.empresa.id, E2E.outraEmpresa.id, E2E.painel.id, E2E.compras.id, E2E.rgo.id];
  const codigosFixos = [E2E.obras.a1.codigo, E2E.obras.a2.codigo, E2E.obras.b1.codigo, E2E.painel.obra.codigo, E2E.compras.obra.codigo, E2E.rgo.obra.codigo];

  // Integrações (com vínculos e execuções, por cascata) antes de lançamentos e obras que as referenciam.
  await db.delete(lancamento).where(inArray(lancamento.empresaId, fixas));
  await db.delete(integracao).where(inArray(integracao.empresaId, fixas));
  // Sem worker no e2e, o pedido de sincronização da execução anterior continua na fila e o seguinte seria recusado.
  const fila = await getPool().query("select to_regclass('pgboss.job') as tabela");
  if (fila.rows[0].tabela) await getPool().query("delete from pgboss.job where singleton_key = $1", [E2E.integracao.id]);

  // Meses do RGO que a execução anterior deixou fechados.
  await db.delete(rgoMensal).where(inArray(rgoMensal.empresaId, fixas));

  // Importações que testes anteriores criaram nas empresas fixas.
  await db.delete(importacao).where(inArray(importacao.empresaId, fixas));

  // Obras extras nas empresas fixas.
  const extras = await db
    .select({ id: obra.id })
    .from(obra)
    .where(and(inArray(obra.empresaId, fixas), notInArray(obra.codigo, codigosFixos)));
  if (extras.length) {
    const ids = extras.map((o) => o.id);
    await db.delete(lancamento).where(inArray(lancamento.obraId, ids));
    await db.delete(obra).where(inArray(obra.id, ids));
  }

  // Empresas criadas pela interface (nome E2E Construtora ...) e tudo que pende delas.
  const criadas = await db
    .select({ id: organization.id })
    .from(organization)
    .where(like(organization.name, "E2E Construtora %"));
  if (criadas.length) {
    const ids = criadas.map((o) => o.id);
    await db.delete(lancamento).where(inArray(lancamento.empresaId, ids));
    await db.delete(integracao).where(inArray(integracao.empresaId, ids));
    await db.delete(importacao).where(inArray(importacao.empresaId, ids));
    await db.delete(obra).where(inArray(obra.empresaId, ids));
    await db.delete(categoria).where(inArray(categoria.empresaId, ids));
    await db.delete(auditoria).where(inArray(auditoria.empresaId, ids));
    await db.delete(organization).where(inArray(organization.id, ids));
  }

  // Usuários criados pela interface.
  await db.delete(user).where(like(user.email, "cli-%@rgo.test"));
}

/**
 * Dados do painel (empresa "E2E Painel"): valores redondos e datas relativas a HOJE, para que o período
 * padrão (12 meses) e as faixas de vencimento sejam sempre os mesmos. Totais esperados nos testes:
 * receita R$ 8.000 (+ R$ 3.000 a receber), custo R$ 2.500 (+ R$ 1.700 a pagar), orçado R$ 10.000,
 * aporte de R$ 5.000 fora da margem. Tudo na etapa Estrutura, menos os R$ 700 de previsão.
 */
async function semearPainel(obraId: string) {
  const db = getDb();
  const empresaId = E2E.painel.id;
  const hoje = hojeEmSaoPaulo();
  const competencia = `${mesDe(hoje)}-01`;
  const cats = await db.select({ id: categoria.id, nome: categoria.nome }).from(categoria).where(eq(categoria.empresaId, empresaId));
  const cat = (nome: string) => cats.find((c) => c.nome === nome)!.id;

  await db.delete(orcamento).where(eq(orcamento.empresaId, empresaId));
  await db.delete(etapa).where(eq(etapa.empresaId, empresaId));
  const [estrutura] = await db.insert(etapa).values({ empresaId, obraId, codigo: "01", nome: "Estrutura" }).returning({ id: etapa.id });
  const etapaId = estrutura!.id;
  await db.insert(orcamento).values({ empresaId, obraId, etapaId, categoriaId: cat("Materiais de construção"), valorPrevistoCentavos: 1_000_000 });

  const base = { empresaId, obraId, dataCompetencia: competencia } as const;
  await db.insert(lancamento).values([
    { ...base, tipo: "custo", etapaId, categoriaId: cat("Materiais de construção"), valorCentavos: 250_000, contraparte: "Cimento Já Pago", documento: "NF 100" },
    { ...base, tipo: "custo", etapaId, categoriaId: cat("Materiais de construção"), valorCentavos: 100_000, situacao: "a_realizar", dataVencimento: somarDias(hoje, 10), contraparte: "Aço A Pagar", documento: "NF 101" },
    { ...base, tipo: "custo", categoriaId: cat("Mão de obra direta"), valorCentavos: 70_000, situacao: "a_realizar", dataVencimento: somarDias(hoje, 50), isPrevisao: true },
    { ...base, tipo: "receita", categoriaId: cat("Medições e vendas"), valorCentavos: 800_000 },
    { ...base, tipo: "receita", categoriaId: cat("Medições e vendas"), valorCentavos: 300_000, situacao: "a_realizar", dataVencimento: somarDias(hoje, 40) },
    { ...base, tipo: "receita", categoriaId: cat("Medições e vendas"), valorCentavos: 500_000, classe: "aporte" },
  ]);
}

/**
 * Compras da empresa "E2E Compras", em reais. Orçado: 10.000, tudo no item Concreto usinado.
 * - PC 10: 3.000, entregue e pago 2.000; os 1.000 que faltam já estão no título de previsão 500, do próprio pedido.
 * - PC 11: 700 ainda sem autorização, não soma.
 * - PC 12: 1.300 de um fornecedor com uma previsão avulsa de 300: fica a conferir, e só 1.000 somam.
 * - CT 5: 4.000 a medir, sem nada no contas a pagar.
 * Comprometido = 2.000 pagos + 1.300 de previsão + 5.000 de pedidos e contratos = 8.300, 83% do orçado.
 */
async function semearCompras(obraId: string) {
  const db = getDb();
  const empresaId = E2E.compras.id;
  const hoje = hojeEmSaoPaulo();
  const base = { empresaId, obraId };
  const [material] = await db.select({ id: categoria.id }).from(categoria).where(and(eq(categoria.empresaId, empresaId), eq(categoria.nome, "Materiais de construção")));
  const [i] = await db.insert(integracao).values({ empresaId, erp: "sienge", nome: "E2E Sienge Compras", endereco: "e2e-compras" }).returning({ id: integracao.id });
  const integracaoId = i!.id;

  await db.delete(orcamentoItem).where(eq(orcamentoItem.obraId, obraId));
  await db.delete(etapa).where(eq(etapa.obraId, obraId));
  await db.insert(etapa).values({ ...base, codigo: "01", nome: "Estrutura" });
  await db.insert(orcamentoItem).values({ ...base, versao: 1, origem: "erp", unidadeCodigo: "1", unidadeNome: "Torre", codigo: "01.001", itemOrigem: "11", descricao: "Concreto usinado", valorOrcadoCentavos: 10_000_00, idOrigem: `${integracaoId}:item:1:v1:1:11` });

  const conta = { ...base, integracaoId, origem: "erp", tipo: "custo", categoriaId: material!.id, dataCompetencia: `${mesDe(hoje)}-01`, parcela: "1" } as const;
  await db.insert(lancamento).values([
    { ...conta, idOrigem: "e2e:400", titulo: "400", valorCentavos: 2000_00, contraparte: "Concreteira E2E", credorOrigem: "7", moduloOrigem: "AC" },
    { ...conta, idOrigem: "e2e:500", titulo: "500", valorCentavos: 1000_00, situacao: "a_realizar", isPrevisao: true, dataVencimento: somarDias(hoje, 20), contraparte: "Concreteira E2E", credorOrigem: "7", moduloOrigem: "AC" },
    { ...conta, idOrigem: "e2e:501", titulo: "501", valorCentavos: 300_00, situacao: "a_realizar", isPrevisao: true, dataVencimento: somarDias(hoje, 25), contraparte: "Vidros E2E", credorOrigem: "8", moduloOrigem: "CP" },
  ]);

  const compras = [
    { tipo: "pedido", numero: "PC 10", valor: 3000, falta: 1000, fornecedor: "Concreteira E2E", fornecedorOrigem: "7", descricao: "Concreto fck 30", situacao: "autorizado", tituloPrevisao: "500", iniciado: true },
    { tipo: "pedido", numero: "PC 11", valor: 700, falta: 700, fornecedor: "Pisos E2E", fornecedorOrigem: "9", descricao: "Porcelanato", situacao: "a_autorizar" },
    { tipo: "pedido", numero: "PC 12", valor: 1300, falta: 1300, fornecedor: "Vidros E2E", fornecedorOrigem: "8", descricao: "Vidro temperado", situacao: "autorizado" },
    { tipo: "contrato", numero: "CT 5", valor: 6000, falta: 4000, fornecedor: "Empreiteira E2E", fornecedorOrigem: "10", descricao: "Mão de obra da estrutura", situacao: "autorizado", iniciado: true },
  ] as const;
  for (const { valor, falta, ...c } of compras) {
    const [criado] = await db.insert(compromisso).values({ ...base, integracaoId, obraOrigem: "1", idOrigem: c.numero, valorCentavos: valor * 100, saldoCentavos: falta * 100, detalhado: true, data: somarDias(hoje, -30), ...c }).returning({ id: compromisso.id });
    await db.insert(compromissoApropriacao).values({ ...base, compromissoId: criado!.id, unidadeCodigo: "1", itemCodigo: "11", saldoCentavos: falta * 100 });
    if (c.tipo === "contrato") await db.insert(medicao).values({ ...base, compromissoId: criado!.id, numero: 1, data: somarDias(hoje, -5), valorCentavos: 2000_00, situacao: "autorizado", finalizada: true, titulos: ["399"] });
  }
  await db.insert(solicitacaoCompra).values({ ...base, integracaoId, obraOrigem: "1", idOrigem: "900/1", numero: "900", item: 1, descricao: "Tinta acrílica", quantidade: 40, unidadeMedida: "lata", estimadoCentavos: 2000_00, situacao: "autorizado" });
  // A mesma conta que a sincronização faz ao terminar de ler.
  await db.transaction(async (tx) => {
    await recalcularCompromissos(tx, [obraId]);
    await marcarLeitura(tx, [obraId]);
  });
}

/**
 * Obra da empresa "E2E RGO", em reais. No fim do mês passado: orçado 100.000, pago 50.000 (20.000 deles já no mês
 * retrasado) e a pagar 15.000, dos quais 5.000 de previsão. Comprometido = 65.000. Recebido 75.000 (50.000 no mês
 * retrasado). A nota de 7.000 tem data deste mês e fica de fora do mês passado.
 */
async function semearRgo(obraId: string) {
  const db = getDb();
  const empresaId = E2E.rgo.id;
  const hoje = hojeEmSaoPaulo();
  const passado = adicionarMeses(mesDe(hoje), -1);
  const retrasado = adicionarMeses(passado, -1);
  const cats = await db.select({ id: categoria.id, nome: categoria.nome }).from(categoria).where(eq(categoria.empresaId, empresaId));
  const cat = (nome: string) => cats.find((c) => c.nome === nome)!.id;

  await db.delete(orcamento).where(eq(orcamento.empresaId, empresaId));
  await db.delete(etapa).where(eq(etapa.empresaId, empresaId));
  const [estrutura] = await db.insert(etapa).values({ empresaId, obraId, codigo: "01", nome: "Estrutura" }).returning({ id: etapa.id });
  const custo = { empresaId, obraId, tipo: "custo", etapaId: estrutura!.id, categoriaId: cat("Materiais de construção") } as const;
  const receita = { empresaId, obraId, tipo: "receita", categoriaId: cat("Medições e vendas") } as const;
  await db.insert(orcamento).values({ empresaId, obraId, etapaId: estrutura!.id, categoriaId: custo.categoriaId, valorPrevistoCentavos: 100_000_00 });
  await db.insert(lancamento).values([
    { ...custo, valorCentavos: 20_000_00, dataCompetencia: `${retrasado}-10`, dataLiquidacao: `${retrasado}-12` },
    { ...custo, valorCentavos: 30_000_00, dataCompetencia: `${passado}-05`, dataLiquidacao: `${passado}-08` },
    { ...custo, valorCentavos: 10_000_00, situacao: "a_realizar", dataCompetencia: `${passado}-20`, dataVencimento: somarDias(hoje, 40) },
    { ...custo, valorCentavos: 5_000_00, situacao: "a_realizar", isPrevisao: true, dataCompetencia: `${passado}-20`, dataVencimento: somarDias(hoje, 60) },
    { ...custo, valorCentavos: 7_000_00, situacao: "a_realizar", dataCompetencia: hoje, dataVencimento: somarDias(hoje, 30) },
    { ...receita, valorCentavos: 50_000_00, dataCompetencia: `${retrasado}-15`, dataLiquidacao: `${retrasado}-15` },
    { ...receita, valorCentavos: 25_000_00, dataCompetencia: `${passado}-15`, dataLiquidacao: `${passado}-15` },
  ]);
}

/**
 * Prepara o banco para o e2e: migrations + usuários, empresas e obras fixas. Idempotente, então
 * pode rodar repetidas vezes no banco develop sem acumular lixo.
 */
export default async function globalSetup() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL ausente: o e2e precisa de um Postgres (branch develop).");
  await runMigrations(url);

  const db = getDb();
  for (const e of [E2E.empresa, E2E.outraEmpresa, E2E.painel, E2E.compras, E2E.rgo]) {
    await db
      .insert(organization)
      .values({ id: e.id, name: e.nome, slug: e.slug, createdAt: new Date() })
      .onConflictDoNothing();
  }

  await limparResiduos();

  // A empresa fixa precisa de categorias para os testes de lançamento.
  for (const empresaId of [E2E.empresa.id, E2E.painel.id, E2E.compras.id, E2E.rgo.id]) {
    await db
      .insert(categoria)
      .values(CATEGORIAS_PADRAO.map((c) => ({ empresaId, ...c })))
      .onConflictDoNothing();
  }

  const obraIds: Record<string, string> = {};
  for (const [empresaId, o] of [
    [E2E.empresa.id, E2E.obras.a1],
    [E2E.empresa.id, E2E.obras.a2],
    [E2E.outraEmpresa.id, E2E.obras.b1],
    [E2E.painel.id, E2E.painel.obra],
    [E2E.compras.id, E2E.compras.obra],
    [E2E.rgo.id, E2E.rgo.obra],
  ] as const) {
    await db.insert(obra).values({ empresaId, codigo: o.codigo, nome: o.nome, status: "ativa" }).onConflictDoNothing();
    const [linha] = await db
      .select({ id: obra.id })
      .from(obra)
      .where(and(eq(obra.empresaId, empresaId), eq(obra.codigo, o.codigo)));
    obraIds[o.codigo] = linha!.id;
  }

  await semearPainel(obraIds[E2E.painel.obra.codigo]!);
  await semearCompras(obraIds[E2E.compras.obra.codigo]!);
  await semearRgo(obraIds[E2E.rgo.obra.codigo]!);

  for (const u of [E2E.admin, E2E.empresaUser, E2E.clienteUser, E2E.semVinculo, E2E.rgo.leitor]) {
    const { id } = await upsertUsuarioCredencial({
      email: u.email,
      name: u.nome,
      password: E2E.senha,
      role: u === E2E.admin ? "admin" : "user",
    });
    if (u.membro) {
      const doRgo = u === E2E.rgo.leitor;
      await db
        .insert(member)
        .values({
          id: `e2e-m-${doRgo ? "rgo" : u.membro}`,
          organizationId: doRgo ? E2E.rgo.id : E2E.empresa.id,
          userId: id,
          role: u.membro,
          createdAt: new Date(),
        })
        .onConflictDoNothing();
    }
    if (u === E2E.clienteUser) {
      await db
        .insert(obraAcesso)
        .values({ usuarioId: id, obraId: obraIds[E2E.obras.a1.codigo]!, empresaId: E2E.empresa.id })
        .onConflictDoNothing();
    }
  }

  // Sienge falso (HTTP local) + uma integração apontando para ele. O servidor do Playwright roda com
  // ERP_ALLOW_CUSTOM_BASE_URL=true, então aceita esse endereço. Sem worker no e2e: o que sincroniza de
  // verdade é coberto nos testes de integração; aqui a tela é exercitada contra o ERP falso.
  const fake = await iniciarFakeSienge("e2e");
  fake.dados.empreendimentos = [empreendimento(Number(E2E.integracao.obraErp.id), E2E.integracao.obraErp.nome), empreendimento(102, "Empreendimento E2E Cento e Dois")];

  const credenciais = criptografar(JSON.stringify(CREDENCIAIS_FAKE), `integracao:${E2E.integracao.id}`);
  await db.insert(integracao).values({
    id: E2E.integracao.id,
    empresaId: E2E.empresa.id,
    erp: "sienge",
    nome: E2E.integracao.nome,
    endereco: fake.url,
    credenciaisEnc: credenciais.valor,
    chaveVersao: credenciais.versao,
    status: "pausada",
    config: { indexadorCorrecaoId: 1, limiteRestDia: 1000, limiteBulkDia: 100 },
  });
  // Uma execução de hoje já concluída, para o histórico e as barras de consulta terem o que mostrar sem precisar de worker.
  const antes = new Date(Date.now() - 80_000);
  await db.insert(sincronizacao).values({
    empresaId: E2E.empresa.id,
    integracaoId: E2E.integracao.id,
    gatilho: "agendada",
    status: "concluida_com_erros",
    escopo: { tipo: "incremental" },
    iniciadaEm: antes,
    finalizadaEm: new Date(antes.getTime() + 75_000),
    lidos: 12,
    gravados: 9,
    ignorados: 2,
    erros: 1,
    chamadasRest: 118,
    chamadasBulk: 12,
    log: [
      { em: antes.toISOString(), nivel: "info", msg: "Início da sincronização incremental" },
      { em: antes.toISOString(), nivel: "aviso", msg: "Parcela 77 sem rateio por obra: ignorada (e2e)" },
    ],
  });

  await getPool().end();

  // Aquece as rotas (compilação do dev server) para os testes não pagarem esse custo em paralelo.
  // O cookie é falso: só faz a requisição passar do proxy e chegar à página, que recusa a sessão.
  await fetch(`${ENDERECO}/login`).catch(() => undefined);
  const telas = ["/dashboard", "/dashboard/periodo", "/painel-da-obra", "/rgo-mensal", "/orcamento", "/planejamento", "/suprimentos", "/contas-a-pagar", "/contas-pagas", "/obras", "/admin/empresas", "/integracoes", "/api/auth/get-session", "/api/health"];
  for (const rota of telas) {
    await fetch(ENDERECO + rota, { redirect: "manual", headers: { cookie: "better-auth.session_token=aquecimento" } }).catch(() => undefined);
  }

  return async () => {
    await fake.fechar();
  };
}
