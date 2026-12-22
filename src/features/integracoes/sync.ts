import { and, desc, eq, inArray, lt, ne, or, sql } from "drizzle-orm";
import { registrarAuditoria } from "@/features/auditoria/registrar";
import { recalcularCompromissos } from "@/features/suprimentos/recalcular";
import type { SyncStatus } from "@/lib/domain";
import { getDb } from "@/server/db/client";
import { getEnv } from "@/server/env";
import { integracao, integracaoObra, obra, sincronizacao } from "@/server/db/schema";
import { type ConfigIntegracao, lerConfig } from "./config";
import { descriptografar } from "./crypto";
import { ContadorChamadas, type CotaDiaria } from "./erp/contador";
import { type TipoJanela, consultasDaSincronizacao, hojeISO, janelaDaSincronizacao } from "./erp/periodos";
import { type AmbienteAdapter, type FabricaAdapter, criarAdapter } from "./erp/registro";
import { mensagemDeErro } from "./sienge/adapter";
import { type Contagem, type ContextoSync, type Db, Diario, ehLimiteDeUso } from "./sincronizacao/contexto";
import { ResumoLancamentos, sincronizarLancamentos } from "./sincronizacao/lancamentos";
import { sincronizarPlanejamento } from "./sincronizacao/planejamento";
import { SessaoCategorias, SessaoEtapas } from "./sincronizacao/sessoes";
import { sincronizarSuprimentos } from "./sincronizacao/suprimentos";

/** Coluna `sincronizacao.escopo`. */
export type EscopoSync = {
  tipo: TipoJanela;
  /** A cota de consultas acabou antes do fim: a próxima do mesmo tipo pula as consultas `feitas`. */
  interrompida?: boolean;
  feitas?: string[];
};

export type AmbienteSync = {
  fabrica?: FabricaAdapter;
  ambiente?: AmbienteAdapter;
  /** Para teste. */
  hoje?: () => string;
};

export type ResultadoSync = { executada: false; motivo: string } | ({ executada: true; status: SyncStatus } & Contagem);

/** Execução "presa" (processo caiu): depois disso outra tentativa pode reassumir. */
const EXECUCAO_PRESA_MINUTOS = 30;

/**
 * Executa UMA sincronização (linha já criada em `sincronizacao`, status "enfileirada").
 * Pode ser chamada de novo para a mesma linha (reentrega da fila): só a primeira reserva executa.
 * Tudo é idempotente e gravado aos poucos: se cair no meio, a próxima execução completa.
 */
export async function executarSincronizacao(sincronizacaoId: string, amb: AmbienteSync = {}): Promise<ResultadoSync> {
  const db = getDb();
  const hoje = (amb.hoje ?? (() => hojeISO()))();

  // 1) Reserva: só uma execução por linha (e reassume se a anterior ficou presa).
  const [reserva] = await db
    .update(sincronizacao)
    .set({ status: "executando", iniciadaEm: new Date() })
    .where(
      and(
        eq(sincronizacao.id, sincronizacaoId),
        or(
          eq(sincronizacao.status, "enfileirada"),
          and(eq(sincronizacao.status, "executando"), lt(sincronizacao.iniciadaEm, sql`now() - ${EXECUCAO_PRESA_MINUTOS} * interval '1 minute'`)),
        ),
      ),
    )
    .returning();
  if (!reserva) return { executada: false, motivo: "A sincronização não está aguardando execução (já executada ou em andamento)." };

  const diario = new Diario();
  const cont: Contagem = { lidos: 0, gravados: 0, ignorados: 0, erros: 0 };
  const pedido = (reserva.escopo ?? {}) as Partial<EscopoSync>;
  const tipoJanela: TipoJanela = reserva.gatilho === "carga_historica" || pedido.tipo === "historica" ? "historica" : "incremental";
  const escopo: EscopoSync = { tipo: tipoJanela };
  let chamadas = new ContadorChamadas();
  /** O que fica gravado na linha da execução, tanto durante quanto no fim. */
  const andamento = () => ({ ...cont, escopo, log: diario.json(), chamadasRest: chamadas.rest, chamadasBulk: chamadas.bulk });

  const [integ] = await db.select().from(integracao).where(eq(integracao.id, reserva.integracaoId));

  try {
    if (!integ) throw new Error("Integração não encontrada.");

    // 2) Outra execução da MESMA integração em andamento? Não disputa o ERP (limites de taxa).
    const [concorrente] = await db
      .select({ id: sincronizacao.id })
      .from(sincronizacao)
      .where(
        and(
          eq(sincronizacao.integracaoId, integ.id),
          eq(sincronizacao.status, "executando"),
          ne(sincronizacao.id, sincronizacaoId),
          sql`${sincronizacao.iniciadaEm} > now() - ${EXECUCAO_PRESA_MINUTOS} * interval '1 minute'`,
        ),
      );
    if (concorrente) throw new Error("Já existe outra sincronização desta integração em andamento. Aguarde terminar.");

    const config = lerConfig(integ.config);
    chamadas = new ContadorChamadas(await cotasDoDia(db, integ.erp, integ.endereco, config));

    const credenciais = JSON.parse(descriptografar(integ.credenciaisEnc ?? "", `integracao:${integ.id}`)) as { usuario: string; senha: string };
    const adapter = (amb.fabrica ?? criarAdapter)(
      { erp: integ.erp, endereco: integ.endereco, credenciais, config },
      { ...(amb.ambiente ?? { permitirCustom: getEnv().ERP_ALLOW_CUSTOM_BASE_URL }), contador: chamadas },
    );

    // 3) Só sincroniza o que está vinculado a uma obra do EVCO.
    const vinculos = await db
      .select({ idOrigem: integracaoObra.idOrigem, obraId: integracaoObra.obraId })
      .from(integracaoObra)
      .where(eq(integracaoObra.integracaoId, integ.id));
    if (vinculos.length === 0) throw new Error("Nenhuma obra do ERP está vinculada a uma obra do EVCO. Vincule as obras antes de sincronizar.");

    const janela = janelaDaSincronizacao(tipoJanela, config, hoje);
    diario.add("info", `Sincronização ${tipoJanela}: ${janela.inicio} a ${janela.fim}, por competência, vencimento e pagamento; ${vinculos.length} obra(s) vinculada(s).`);

    const c: ContextoSync = {
      db,
      adapter,
      integracaoId: integ.id,
      empresaId: integ.empresaId,
      config,
      hoje,
      obras: new Map(vinculos.map((v) => [v.idOrigem, v.obraId])),
      categorias: new SessaoCategorias(db, integ.empresaId, config),
      etapas: new SessaoEtapas(db, integ.empresaId),
      diario,
      cont,
      salvar: async () => {
        await db.update(sincronizacao).set(andamento()).where(eq(sincronizacao.id, sincronizacaoId));
      },
    };
    await c.salvar();

    // 4) Contas a pagar e a receber; depois orçamento e avanço; por fim pedidos e contratos, que dependem das duas
    //    leituras: das notas, para saber o que reler, e do orçamento, para casar os itens.
    const consultas = consultasDaSincronizacao(tipoJanela, config, hoje);
    const feitas = await consultasFeitasAntes(db, integ.id, sincronizacaoId, tipoJanela);
    if (feitas.size > 0) diario.add("info", `Continuando a sincronização anterior, interrompida pelo limite de consultas: ${feitas.size} consulta(s) já feita(s).`);
    const resumo = new ResumoLancamentos();
    const limites = new Set<string>();
    /** Uma parte da leitura. Devolve false se a cota do ERP acabou no meio dela. */
    const parte = async (ler: () => Promise<void>): Promise<boolean> => {
      try {
        await ler();
        return true;
      } catch (erro) {
        if (!ehLimiteDeUso(erro)) throw erro;
        limites.add(mensagemDeErro(erro));
        return false;
      }
    };
    const terminouLancamentos = await parte(async () => {
      for (const tipo of ["custo", "receita"] as const) await sincronizarLancamentos(c, tipo, consultas, feitas, resumo);
    });
    if (terminouLancamentos) {
      // Se os lançamentos terminaram, na próxima eles são lidos de novo desde o início.
      feitas.clear();
      await db.update(obra).set({ erpLidoEm: new Date() }).where(inArray(obra.id, [...new Set(vinculos.map((v) => v.obraId))]));
      const sempre = tipoJanela === "historica" || reserva.gatilho === "manual";
      await parte(() => sincronizarPlanejamento(c, { historica: tipoJanela === "historica", sempre }));
      // São cotas diferentes no ERP: a do orçamento pode ter acabado e a dos pedidos não.
      await parte(() => sincronizarSuprimentos(c, { sempre }));
    }
    resumo.relatar(c);
    await refazerContaDasCompras(db, integ.id);
    if (limites.size > 0) {
      if (feitas.size > 0) Object.assign(escopo, { interrompida: true, feitas: [...feitas] });
      diario.add("aviso", `${[...limites].join(" ")} O que já foi lido está gravado; o restante continua na próxima sincronização.`);
      cont.erros++;
    }

    const status: SyncStatus = cont.erros > 0 ? "concluida_com_erros" : "concluida";
    diario.add("info", `${limites.size > 0 ? "Interrompida" : "Concluída"}: ${cont.lidos} lido(s), ${cont.gravados} gravado(s), ${cont.ignorados} sem mudança/ignorado(s), ${cont.erros} problema(s); ${chamadas.bulk} consulta(s) BULK e ${chamadas.rest} REST.`);
    await db.transaction(async (tx) => {
      await tx.update(sincronizacao).set({ status, finalizadaEm: new Date(), ...andamento() }).where(eq(sincronizacao.id, sincronizacaoId));
      await tx.update(integracao).set({ ultimaSyncEm: new Date(), status: "ativa", ultimoErro: null }).where(eq(integracao.id, integ.id));
      await registrarAuditoria(tx, { userId: "sistema", nome: "Sistema (sincronização)" }, {
        acao: "sincronizar",
        entidade: "integracao",
        entidadeId: integ.id,
        empresaId: integ.empresaId,
        resumo: `Sincronização ${integ.nome}: ${cont.gravados} gravado(s), ${cont.erros} problema(s)`,
        depois: { ...cont, gatilho: reserva.gatilho, escopo: tipoJanela },
      });
    });
    return { executada: true, status, ...cont };
  } catch (erro) {
    const mensagem = mensagemDeErro(erro);
    diario.add("erro", mensagem);
    cont.erros++;
    await db
      .update(sincronizacao)
      .set({ status: "falhou", finalizadaEm: new Date(), ...andamento() })
      .where(eq(sincronizacao.id, sincronizacaoId));
    if (integ) {
      await db.update(integracao).set({ status: "erro", ultimoErro: mensagem.slice(0, 500) }).where(eq(integracao.id, integ.id));
      await refazerContaDasCompras(db, integ.id); // o que foi gravado antes da falha fica
    }
    return { executada: true, status: "falhou", ...cont };
  }
}

/** Mesmo sem ler pedidos e contratos: as previsões e notas que chegaram mudam quanto deles entra no comprometido. */
async function refazerContaDasCompras(db: Db, integracaoId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const obras = await tx.selectDistinct({ id: integracaoObra.obraId }).from(integracaoObra).where(eq(integracaoObra.integracaoId, integracaoId));
    await recalcularCompromissos(tx, obras.map((o) => o.id));
  });
}

/** Tetos do dia e o que já foi gasto hoje (Brasília) em todas as integrações do mesmo endereço: a cota é do cliente no ERP. */
async function cotasDoDia(db: Db, erp: string, endereco: string, config: ConfigIntegracao): Promise<Record<"rest" | "bulk", CotaDiaria>> {
  const [r] = (
    await db.execute(sql`
      select coalesce(sum(s.chamadas_bulk), 0)::int as bulk, coalesce(sum(s.chamadas_rest), 0)::int as rest
      from sincronizacao s join integracao i on i.id = s.integracao_id
      where i.erp = ${erp}::erp and lower(i.endereco) = lower(${endereco})
        and s.iniciada_em >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'`)
  ).rows as { bulk: number; rest: number }[];
  return { bulk: { limite: config.limiteBulkDia, usadasHoje: r?.bulk ?? 0 }, rest: { limite: config.limiteRestDia, usadasHoje: r?.rest ?? 0 } };
}

/** Se a última execução do mesmo tipo parou pela cota, as consultas que ela já tinha feito. */
async function consultasFeitasAntes(db: Db, integracaoId: string, atualId: string, tipo: TipoJanela): Promise<Set<string>> {
  const [anterior] = await db
    .select({ escopo: sincronizacao.escopo })
    .from(sincronizacao)
    .where(
      and(
        eq(sincronizacao.integracaoId, integracaoId),
        ne(sincronizacao.id, atualId),
        inArray(sincronizacao.status, ["concluida", "concluida_com_erros"]),
        sql`${sincronizacao.escopo}->>'tipo' = ${tipo}`,
        sql`${sincronizacao.createdAt} > now() - interval '7 days'`,
      ),
    )
    .orderBy(desc(sincronizacao.createdAt))
    .limit(1);
  const escopo = (anterior?.escopo ?? {}) as Partial<EscopoSync>;
  return new Set(escopo.interrompida ? (escopo.feitas ?? []) : []);
}
