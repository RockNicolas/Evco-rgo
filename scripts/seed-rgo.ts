import { buildContext } from "../src/features/auth/context";
import { type Mes, adicionarMeses, mesDe, mesesEntre, primeiroDiaDoMes, ultimoDiaDoMes } from "../src/features/dashboards/periodo";
import { obrasVisiveis } from "../src/features/resultado/queries";
import { type Pedaco, fisicoDoMes, montarFoto } from "../src/features/rgo/calculos";
import type { Guardado } from "../src/features/rgo/foto";
import { lerAvanco, lerCalendario, lerPedacos } from "../src/features/rgo/queries";
import { rgoMensal } from "../src/server/db/schema";
import { withScope } from "../src/server/db/scope";

/** Lê tudo, como a tela lê para o administrador. */
const LEITOR = buildContext({ user: { id: "demo", name: "Sistema", email: "", role: "admin" }, memberships: [], acessos: [] });

const COMENTARIOS = [
  "Mês dentro do planejado. As entregas de aço chegaram na data e a equipe trabalhou completa.",
  "A chuva parou a concretagem por seis dias e explica parte do atraso.",
  "Compramos o material da próxima etapa com antecedência para segurar o preço. Por isso o comprometido subiu mais que o avanço.",
];

const somar = (pedacos: readonly Pedaco[], parte: Pedaco["parte"]) => pedacos.reduce((s, p) => (p.parte === parte ? s + p.valor : s), 0);

/**
 * Fecha os meses passados de cada obra, como teriam sido fechados na época. Só o que tem data dá para reconstruir;
 * previsões, pedidos e contratos são os de hoje, reduzidos na proporção do que já tinha sido pago.
 */
export async function fecharMesesDemo(obraIds: readonly string[], fechadoPor: string, hoje: string): Promise<number> {
  return withScope(LEITOR, async (tx) => {
    let total = 0;
    for (const obra of (await obrasVisiveis(tx, LEITOR)).filter((o) => obraIds.includes(o.id))) {
      const { inicio, meses } = await lerCalendario(tx, LEITOR, obra, hoje);
      const terminado = adicionarMeses(mesDe(hoje), -1);
      const fim = meses.at(-1);
      if (inicio === null || fim === undefined) continue;
      const avanco = await lerAvanco(tx, LEITOR, obra.id);
      const pagoAgora = somar(await lerPedacos(tx, LEITOR, obra, terminado, hoje), "pago");

      const guardar = async (mes: Mes, i: number) => {
        const ate = ultimoDiaDoMes(mes);
        const atras = mesesEntre(mes, terminado).length - 1;
        const lidos = await lerPedacos(tx, LEITOR, obra, mes, hoje);
        const parcela = pagoAgora > 0 ? Math.min(1, somar(lidos, "pago") / pagoAgora) : 1;
        const pedacos = lidos.map((p) => ({
          ...p,
          valor: p.parte === "previsao" || p.parte === "pedidos" ? Math.round(p.valor * parcela) : p.valor,
          vencimento: p.parte === "previsao" && p.vencimento ? `${adicionarMeses(mesDe(p.vencimento), -atras)}-15` : p.vencimento,
        }));
        const dia = `${adicionarMeses(mes, 1)}-0${4 + (i % 3)}`;
        const lidoEm = obra.erpLidoEm && new Date(`${dia}T10:40:00Z`);
        const { foto } = montarFoto({ ate, pedacos, fisico: fisicoDoMes(avanco, mes), comPedidos: obra.suprimentosLidoEm !== null, erpLidoEm: lidoEm });
        const guardado: Guardado = { versao: 1, foto, anterior: null };
        return { empresaId: obra.empresaId, obraId: obra.id, mes: primeiroDiaDoMes(mes), foto: guardado, comentario: COMENTARIOS[i % 4] ?? null, fechadoPor, fechadoEm: new Date(`${dia}T17:30:00Z`) };
      };
      // A obra concluída já fechou todos; nas demais, o último mês que terminou espera por quem quiser experimentar.
      const ultimo = obra.status === "concluida" ? fim : adicionarMeses(terminado, -1);
      const linhas = [];
      for (const [i, mes] of mesesEntre(inicio, ultimo).entries()) linhas.push(await guardar(mes, i));
      if (linhas.length > 0) await tx.insert(rgoMensal).values(linhas);
      total += linhas.length;
    }
    return total;
  });
}
