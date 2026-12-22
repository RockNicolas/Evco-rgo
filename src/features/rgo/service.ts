import { and, eq } from "drizzle-orm";
import { registrarAuditoria } from "@/features/auditoria/registrar";
import type { AppContext } from "@/features/auth/context";
import { type Mes, adicionarMeses, mesDe, mesPorExtenso, primeiroDiaDoMes } from "@/features/dashboards/periodo";
import { comprometido, somar } from "@/features/resultado/calculos";
import { type ObraEscolhida, obrasVisiveis } from "@/features/resultado/queries";
import { ActionError } from "@/lib/action-result";
import { obra as tabelaObra, rgoMensal } from "@/server/db/schema";
import { type Tx, withScope } from "@/server/db/scope";
import { saldoEmCaixa } from "./calculos";
import { type Foto, type Guardado, fotoCompleta } from "./foto";
import { lerAvanco, lerCalendario, lerPosicaoDoMes } from "./queries";
import type { FecharMesInput, MesDaObra } from "./schema";

/** A obra, travada até o fim da transação: fechar e reabrir ao mesmo tempo deixaria um buraco na sequência dos meses. */
async function travarObra(tx: Tx, ctx: AppContext, obraId: string): Promise<ObraEscolhida> {
  await tx.select({ id: tabelaObra.id }).from(tabelaObra).where(eq(tabelaObra.id, obraId)).for("update");
  const obra = (await obrasVisiveis(tx, ctx)).find((o) => o.id === obraId);
  if (!obra) throw new ActionError("Obra não encontrada.");
  return obra;
}

const doMes = (d: MesDaObra) => and(eq(rgoMensal.obraId, d.obraId), eq(rgoMensal.mes, primeiroDiaDoMes(d.mes)));
const resumo = (f: Foto) => ({ comprometido: comprometido(somar(f.etapas)), pago: somar(f.etapas).pago, saldoEmCaixa: saldoEmCaixa(f) });

/** Guarda a posição do mês. Só o próximo da fila pode ser fechado, e só depois que ele termina. */
export async function fecharMes(ctx: AppContext, d: FecharMesInput, hoje: string): Promise<{ mes: Mes }> {
  return withScope(ctx, async (tx) => {
    const obra = await travarObra(tx, ctx, d.obraId);
    const { fechamentos, aFechar, inicio } = await lerCalendario(tx, ctx, obra, hoje);
    const nome = mesPorExtenso(d.mes);
    if (fechamentos.some((f) => f.mes === d.mes)) throw new ActionError(`O RGO de ${nome} já foi fechado.`);
    if (d.mes >= mesDe(hoje)) throw new ActionError(`O RGO de ${nome} só pode ser fechado depois que o mês terminar.`);
    if (d.mes !== aFechar) throw new ActionError(aFechar ? `Os meses se fecham em ordem. O próximo é ${mesPorExtenso(aFechar)}.` : "Não há mês para fechar nesta obra.");

    const avanco = await lerAvanco(tx, ctx, obra.id);
    const { foto } = await lerPosicaoDoMes(tx, ctx, obra, d.mes, avanco, hoje);
    if (!fotoCompleta(foto)) throw new ActionError("Não foi possível guardar o retrato deste mês.");
    const mesAnterior = adicionarMeses(d.mes, -1);
    const semAnterior = fechamentos.length > 0 || inicio === null || mesAnterior < inicio;
    const guardado: Guardado = {
      versao: 2,
      foto,
      anterior: semAnterior ? null : { mes: mesAnterior, foto: (await lerPosicaoDoMes(tx, ctx, obra, mesAnterior, avanco, hoje)).foto },
    };
    const [criado] = await tx
      .insert(rgoMensal)
      .values({ empresaId: obra.empresaId, obraId: obra.id, mes: primeiroDiaDoMes(d.mes), foto: guardado, comentario: d.comentario || null, fechadoPor: ctx.nome })
      .returning({ id: rgoMensal.id });
    await registrarAuditoria(tx, ctx, {
      acao: "fechar",
      entidade: "rgo_mensal",
      entidadeId: criado!.id,
      empresaId: obra.empresaId,
      resumo: `RGO de ${nome} fechado: ${obra.codigo}`,
      depois: { mes: d.mes, comentario: d.comentario || null, ...resumo(foto) },
    });
    return { mes: d.mes };
  });
}

/** Apaga a foto do último mês fechado. Ela continua inteira na auditoria. */
export async function reabrirMes(ctx: AppContext, d: MesDaObra): Promise<void> {
  await withScope(ctx, async (tx) => {
    const obra = await travarObra(tx, ctx, d.obraId);
    const fechados = await tx.select().from(rgoMensal).where(eq(rgoMensal.obraId, obra.id)).orderBy(rgoMensal.mes);
    const nome = mesPorExtenso(d.mes);
    const alvo = fechados.find((f) => mesDe(f.mes) === d.mes);
    if (!alvo) throw new ActionError(`O RGO de ${nome} não está fechado.`);
    const ultimo = fechados.at(-1)!;
    if (alvo.id !== ultimo.id) throw new ActionError(`Só o último mês fechado pode ser reaberto: ${mesPorExtenso(mesDe(ultimo.mes))}.`);

    await tx.delete(rgoMensal).where(eq(rgoMensal.id, alvo.id));
    await registrarAuditoria(tx, ctx, {
      acao: "reabrir",
      entidade: "rgo_mensal",
      entidadeId: alvo.id,
      empresaId: obra.empresaId,
      resumo: `RGO de ${nome} reaberto: ${obra.codigo}`,
      antes: { mes: d.mes, fechadoEm: alvo.fechadoEm, fechadoPor: alvo.fechadoPor, comentario: alvo.comentario, foto: alvo.foto },
    });
  });
}

/** Troca o comentário de um mês já fechado. Os números não mudam. */
export async function comentarMes(ctx: AppContext, d: FecharMesInput): Promise<void> {
  await withScope(ctx, async (tx) => {
    const [antes] = await tx.select({ id: rgoMensal.id, empresaId: rgoMensal.empresaId, comentario: rgoMensal.comentario }).from(rgoMensal).where(doMes(d));
    const nome = mesPorExtenso(d.mes);
    if (!antes) throw new ActionError(`O RGO de ${nome} não está fechado.`);
    const comentario = d.comentario || null;
    await tx.update(rgoMensal).set({ comentario }).where(eq(rgoMensal.id, antes.id));
    await registrarAuditoria(tx, ctx, {
      acao: "editar",
      entidade: "rgo_mensal",
      entidadeId: antes.id,
      empresaId: antes.empresaId,
      resumo: `Comentário do RGO de ${nome} alterado`,
      antes: { comentario: antes.comentario },
      depois: { comentario },
    });
  });
}
