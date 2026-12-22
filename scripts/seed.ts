import { eq, inArray, like } from "drizzle-orm";
import { upsertUsuarioCredencial } from "../src/server/auth-users";
import { getDb, getPool } from "../src/server/db/client";
import {
  auditoria,
  avancoFisico,
  baixaSemPagamento,
  categoria,
  compromisso,
  compromissoApropriacao,
  etapa,
  importacao,
  integracao,
  integracaoObra,
  lancamento,
  lancamentoApropriacao,
  medicao,
  member,
  obra,
  obraAcesso,
  orcamento,
  orcamentoItem,
  organization,
  solicitacaoCompra,
  user,
} from "../src/server/db/schema";
import { CATEGORIAS_PADRAO } from "../src/features/categorias/service";
import { hojeEmSaoPaulo } from "../src/features/dashboards/periodo";
import { marcarLeitura, recalcularCompromissos } from "../src/features/suprimentos/recalcular";
import { type LancamentoSeed, EMPRESAS, ETAPAS, OBRA_DO_ERP, SUBETAPAS, gerarObra, obrasEm, reais, somaMeses } from "./seed-data";
import { gerarObraErp } from "./seed-erp";
import { fecharMesesDemo } from "./seed-rgo";

/**
 * Dados fictícios para ver o sistema funcionando.
 *   pnpm db:seed             cria (não faz nada se já existirem)
 *   pnpm db:seed --limpar    remove os dados de demonstração
 * Recusa rodar em banco com empresas reais (qualquer empresa que não seja demo-/e2e-).
 */
const SENHA_DEMO = "Demo@12345";
const USUARIOS = [
  { email: "admin@rgo.demo", nome: "Administrador Demo", role: "admin" as const },
  { email: "aurora@rgo.demo", nome: "Ana Aurora", role: "user" as const },
  { email: "horizonte@rgo.demo", nome: "Hugo Horizonte", role: "user" as const },
  { email: "cliente@rgo.demo", nome: "Carla Cliente", role: "user" as const },
];

const idsDemo = EMPRESAS.map((e) => e.id);
const chunk = <T>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

async function limpar() {
  const db = getDb();
  await db.delete(lancamento).where(inArray(lancamento.empresaId, idsDemo));
  await db.delete(importacao).where(inArray(importacao.empresaId, idsDemo)); // depois dos lançamentos (FK)
  await db.delete(obra).where(inArray(obra.empresaId, idsDemo)); // cascata: etapa, orçamento e itens, avanço, baixas, pedidos e contratos, obra_acesso
  await db.delete(categoria).where(inArray(categoria.empresaId, idsDemo));
  await db.delete(integracao).where(inArray(integracao.empresaId, idsDemo)); // cascata: vínculos e execuções
  await db.delete(auditoria).where(inArray(auditoria.empresaId, idsDemo));
  await db.delete(organization).where(inArray(organization.id, idsDemo)); // cascata: member
  await db.delete(user).where(like(user.email, "%@rgo.demo"));
  console.log("Dados de demonstração removidos.");
}

/** Troca códigos por ids e deixa só as colunas da tabela de lançamentos. */
const comIds = ({ etapaCodigo, categoriaGrupo, ...l }: Omit<LancamentoSeed, "origem" | "idOrigem">, etapaId: Map<string, string>, categorias: Map<string, string>) => ({
  etapaId: etapaCodigo ? etapaId.get(etapaCodigo)! : null,
  categoriaId: categorias.get(categoriaGrupo)!,
  tipo: l.tipo,
  situacao: l.situacao,
  classe: l.classe,
  isPrevisao: l.isPrevisao,
  valorCentavos: l.valorCentavos,
  dataCompetencia: l.dataCompetencia,
  dataVencimento: l.dataVencimento,
  dataLiquidacao: l.dataLiquidacao,
  contraparte: l.contraparte,
  documento: l.documento,
  descricao: l.descricao,
});

/** Grava a obra de demonstração como a sincronização gravaria. A integração fica pausada e sem credenciais: nada a chama. */
async function criarObraDoErp(alvo: { empresaId: string; obraId: string }, categorias: Map<string, string>, dados: ReturnType<typeof gerarObraErp>): Promise<number> {
  const db = getDb();
  const lidoEm = new Date();
  const [integ] = await db.insert(integracao).values({ empresaId: alvo.empresaId, erp: "sienge", nome: "Sienge (demonstração)", endereco: "demonstracao", ultimaSyncEm: lidoEm }).returning({ id: integracao.id });
  const integracaoId = integ!.id;
  await db.insert(integracaoObra).values({ ...alvo, integracaoId, idOrigem: "1", planejamentoLidoEm: lidoEm, suprimentosLidoEm: lidoEm });
  await db.update(obra).set({ erpLidoEm: lidoEm }).where(eq(obra.id, alvo.obraId));

  const etapas = await db.insert(etapa).values(dados.etapas.map((e) => ({ ...alvo, ...e }))).returning({ id: etapa.id, codigo: etapa.codigo });
  const etapaId = new Map(etapas.map((e) => [e.codigo, e.id]));
  await db.insert(orcamento).values(
    dados.orcamento.map((i) => ({
      ...alvo, etapaId: etapaId.get(i.etapaCodigo!)!, categoriaId: categorias.get(i.categoriaGrupo)!, valorPrevistoCentavos: i.valorCentavos, versao: 1, vigente: true,
      origem: "erp" as const, idOrigem: `${integracaoId}:bud:1:v1:${i.etapaCodigo}:${i.categoriaGrupo}`,
    })),
  );
  await db.insert(orcamentoItem).values(dados.itens.map((i) => ({ ...alvo, ...i, origem: "erp" as const, idOrigem: `${integracaoId}:${i.idOrigem}` })));
  await db.insert(avancoFisico).values(dados.avanco.map((a) => ({ ...alvo, versao: a.tipo === "planejado" ? 1 : 0, ...a })));
  await db.insert(baixaSemPagamento).values(dados.baixas.map((b) => ({ ...alvo, integracaoId, tipo: "custo" as const, ...b })));

  for (const parte of chunk(dados.lancamentos, 300)) {
    const gravados = await db
      .insert(lancamento)
      .values(parte.map((l) => ({ ...alvo, ...comIds(l, etapaId, categorias), titulo: l.titulo, parcela: l.parcela, tipoBaixa: l.tipoBaixa, credorOrigem: l.credorOrigem, moduloOrigem: l.moduloOrigem, origem: "erp" as const, integracaoId, idOrigem: l.idOrigem })))
      .returning({ id: lancamento.id, idOrigem: lancamento.idOrigem });
    const idDe = new Map(gravados.map((g) => [g.idOrigem, g.id]));
    const fatias = parte.flatMap((l) => l.apropriacoes.map((a) => ({ ...alvo, lancamentoId: idDe.get(l.idOrigem)!, ...a })));
    for (const p of chunk(fatias, 1000)) await db.insert(lancamentoApropriacao).values(p);
  }

  for (const { apropriacoes, medicoes, ...c } of dados.compromissos) {
    const [criado] = await db.insert(compromisso).values({ ...alvo, integracaoId, obraOrigem: "1", detalhado: true, ...c }).returning({ id: compromisso.id });
    const dela = { ...alvo, compromissoId: criado!.id };
    await db.insert(compromissoApropriacao).values(apropriacoes.map((a) => ({ ...dela, ...a })));
    if (medicoes.length > 0) await db.insert(medicao).values(medicoes.map((m) => ({ ...dela, ...m })));
  }
  await db.insert(solicitacaoCompra).values(dados.solicitacoes.map((s) => ({ ...alvo, integracaoId, obraOrigem: "1", ...s })));
  // Quanto de cada compra entra no comprometido é a mesma conta da sincronização.
  await db.transaction(async (tx) => {
    await recalcularCompromissos(tx, [alvo.obraId]);
    await marcarLeitura(tx, [alvo.obraId]);
  });
  return dados.lancamentos.length;
}

async function criar() {
  const db = getDb();

  const existentes = await db.select({ id: organization.id }).from(organization).where(inArray(organization.id, idsDemo));
  if (existentes.length > 0) {
    console.log("Os dados de demonstração já existem. Para recriar, rode `pnpm db:seed --limpar` e depois `pnpm db:seed` de novo.");
    return;
  }

  // 1) Empresas e usuários
  await db.insert(organization).values(
    EMPRESAS.map((e) => ({ id: e.id, name: e.nome, slug: e.id, razaoSocial: e.razaoSocial, cnpj: e.cnpj, ativo: true, createdAt: new Date() })),
  );
  const usuarioId: Record<string, string> = {};
  for (const u of USUARIOS) {
    usuarioId[u.email] = (
      await upsertUsuarioCredencial({ email: u.email, name: u.nome, password: SENHA_DEMO, role: u.role })
    ).id;
  }
  const vinculo = (email: string, empresaId: string, role: "empresa" | "cliente") => ({
    id: `demo-m-${email.split("@")[0]}-${empresaId}`,
    organizationId: empresaId,
    userId: usuarioId[email]!,
    role,
    createdAt: new Date(),
  });
  await db.insert(member).values([
    vinculo("aurora@rgo.demo", "demo-aurora", "empresa"),
    vinculo("horizonte@rgo.demo", "demo-horizonte", "empresa"),
    vinculo("cliente@rgo.demo", "demo-aurora", "cliente"),
    vinculo("cliente@rgo.demo", "demo-horizonte", "cliente"),
  ]);

  // 2) Categorias (padrão) por empresa: grupo -> id
  const categoriaPorEmpresa = new Map<string, Map<string, string>>();
  for (const e of EMPRESAS) {
    const criadas = await db
      .insert(categoria)
      .values(CATEGORIAS_PADRAO.map((c) => ({ empresaId: e.id, ...c })))
      .returning({ id: categoria.id, grupo: categoria.grupo });
    categoriaPorEmpresa.set(e.id, new Map(criadas.map((c) => [c.grupo, c.id])));
  }

  // 3) Obras, etapas, orçamento, avanço e lançamentos
  const obraIdPorCodigo = new Map<string, string>();
  let totalLancamentos = 0;
  const hoje = hojeEmSaoPaulo();
  const obras = obrasEm(hoje);

  for (const o of obras) {
    const empresa = EMPRESAS.find((e) => e.key === o.empresa)!;
    const [criada] = await db
      .insert(obra)
      .values({
        empresaId: empresa.id,
        codigo: o.codigo,
        nome: o.nome,
        status: o.status,
        dataInicio: `${o.inicio}-01`,
        dataFimPrevista: `${somaMeses(o.inicio, o.meses)}-01`,
        cidade: o.cidade,
        uf: o.uf,
        receitaContratadaCentavos: reais(o.receitaReais),
      })
      .returning({ id: obra.id });
    const obraId = criada!.id;
    obraIdPorCodigo.set(o.codigo, obraId);
    const categorias = categoriaPorEmpresa.get(empresa.id)!;
    const alvo = { empresaId: empresa.id, obraId };

    if (o.codigo === OBRA_DO_ERP) {
      const n = await criarObraDoErp(alvo, categorias, gerarObraErp(o, hoje));
      totalLancamentos += n;
      console.log(`  ${o.codigo} ${o.nome}: ${n} lançamentos (como viriam do Sienge)`);
      continue;
    }

    const etapasCriadas = await db
      .insert(etapa)
      .values(ETAPAS.map((e) => ({ empresaId: empresa.id, obraId, codigo: e.codigo, nome: e.nome })))
      .returning({ id: etapa.id, codigo: etapa.codigo });
    const etapaId = new Map(etapasCriadas.map((e) => [e.codigo, e.id]));
    const filhas = await db
      .insert(etapa)
      .values(
        SUBETAPAS.map((s) => ({ empresaId: empresa.id, obraId, codigo: s.codigo, nome: s.nome, paiId: etapaId.get(s.pai)! })),
      )
      .returning({ id: etapa.id, codigo: etapa.codigo });
    for (const f of filhas) etapaId.set(f.codigo, f.id);

    const dados = gerarObra(o, hoje);

    await db.insert(orcamento).values(
      dados.orcamento.map((i) => ({
        empresaId: empresa.id,
        obraId,
        etapaId: i.etapaCodigo ? etapaId.get(i.etapaCodigo)! : null,
        categoriaId: categorias.get(i.categoriaGrupo)!,
        valorPrevistoCentavos: i.valorCentavos,
        versao: 1,
        vigente: true,
        descricao: i.etapaCodigo ? null : "Custo da obra (sem etapa)",
      })),
    );

    if (dados.avanco.length > 0) {
      await db.insert(avancoFisico).values(
        dados.avanco.map((a) => ({ empresaId: empresa.id, obraId, versao: 0, ...a })),
      );
    }

    for (const parte of chunk(dados.lancamentos, 400)) {
      await db.insert(lancamento).values(
        parte.map((l) => ({ ...alvo, ...comIds(l, etapaId, categorias), origem: l.origem, idOrigem: l.idOrigem })),
      );
    }
    totalLancamentos += dados.lancamentos.length;
    console.log(`  ${o.codigo} ${o.nome}: ${dados.lancamentos.length} lançamentos`);
  }

  // 4) O cliente demo enxerga só 3 das obras
  const liberadas = [
    ["AUR-001", "demo-aurora"],
    ["AUR-002", "demo-aurora"],
    ["HOR-001", "demo-horizonte"],
  ] as const;
  await db.insert(obraAcesso).values(
    liberadas.map(([codigo, empresaId]) => ({ usuarioId: usuarioId["cliente@rgo.demo"]!, obraId: obraIdPorCodigo.get(codigo)!, empresaId })),
  );

  // 5) Meses fechados do RGO: o último que terminou fica aberto, para experimentar o botão Fechar mês
  const fechados = await fecharMesesDemo([...obraIdPorCodigo.values()], "Administrador Demo", hoje);

  await db.insert(auditoria).values({
    acao: "criar",
    entidade: "seed",
    resumo: "Dados de demonstração criados",
    usuarioNome: "Sistema",
  });

  console.log(`\nPronto: ${EMPRESAS.length} empresas, ${obras.length} obras, ${totalLancamentos} lançamentos, ${fechados} meses fechados no RGO.`);
  console.log("\nLogins de demonstração (senha de todos: " + SENHA_DEMO + "):");
  console.log("  admin@rgo.demo       Administrador (vê tudo)");
  console.log("  aurora@rgo.demo      Empresa: Construtora Aurora");
  console.log("  horizonte@rgo.demo   Empresa: Engenharia Horizonte");
  console.log("  cliente@rgo.demo     Cliente: só AUR-001, AUR-002 e HOR-001");
}

async function main() {
  try {
    process.loadEnvFile();
  } catch {
    // sem .env
  }
  if (process.env.NODE_ENV === "production") {
    console.error("Recusado: NODE_ENV=production. O seed é só para desenvolvimento.");
    process.exit(1);
  }

  const url = process.env.DATABASE_URL;
  if (url) console.log(`Banco: ${new URL(url).hostname}\n`);

  const db = getDb();
  const todas = await db.select({ id: organization.id, nome: organization.name }).from(organization);
  // Dados de teste conhecidos: demo (seed), e2e (ids fixos ou criadas pela interface, nome "E2E ...") e fixtures.
  const ehTeste = (o: { id: string; nome: string }) =>
    o.id.startsWith("demo-") || o.id.startsWith("e2e-") || o.nome.startsWith("E2E ") || /^t[0-9a-f]{10}-/.test(o.id);
  const naoDemo = todas.filter((o) => !ehTeste(o));
  if (naoDemo.length > 0 && !process.argv.includes("--forcar")) {
    console.error(
      `Recusado: este banco tem empresas que não são de demonstração (${naoDemo
        .slice(0, 3)
        .map((o) => o.nome)
        .join(", ")}${naoDemo.length > 3 ? "..." : ""}).\n` + "O seed é só para bancos de desenvolvimento. Use --forcar se tiver certeza.",
    );
    process.exit(1);
  }

  if (process.argv.includes("--limpar")) await limpar();
  else await criar();
}

main()
  .then(async () => {
    await getPool().end();
    process.exit(0);
  })
  .catch((error) => {
    console.error("Falha no seed:", error instanceof Error ? error.message : error);
    process.exit(1);
  });
