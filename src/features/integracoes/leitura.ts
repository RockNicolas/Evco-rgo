import { hojeEmSaoPaulo } from "@/features/dashboards/periodo";
import { quandoFoi } from "@/features/resultado/lido";
import { formatDateBR } from "@/lib/dates";
import type { SyncStatus } from "@/lib/domain";
import type { ConfigIntegracao } from "./config";

/** Uma obra do EVCO ligada ao ERP: quanto veio dele e quando cada parte foi lida pela última vez. */
export type ObraVinculada = {
  id: string;
  codigo: string;
  nome: string;
  /** Números dos cadastros do ERP que formam a obra. */
  origens: string[];
  contasEm: string | null;
  planejamentoEm: string | null;
  suprimentosEm: string | null;
  lancamentos: number;
  compras: number;
  itens: number;
};

type OQueLe = Pick<ConfigIntegracao, "sincronizarOrcamento" | "sincronizarAvanco" | "sincronizarSuprimentos">;

const maiuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1);
const contar = (n: number, um: string, varios: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;

/**
 * De quando são os dados desta obra. `pendente` = uma parte que a integração deveria ler ainda não veio (a cota do dia
 * acabou, ou o ERP recusou): sem dizer isso, a obra aparece sem orçamento e ninguém sabe por quê.
 */
export function leituraDaObra(o: ObraVinculada, config: OQueLe, agora: Date = new Date()): { pendente: boolean; texto: string; detalhe: string | null } {
  const planejamento = [config.sincronizarOrcamento && "orçamento", config.sincronizarAvanco && "avanço físico"].filter(Boolean).join(" e ");
  const partes = [
    { nome: "contas", em: o.contasEm },
    ...(planejamento ? [{ nome: planejamento, em: o.planejamentoEm }] : []),
    ...(config.sincronizarSuprimentos ? [{ nome: "pedidos e contratos", em: o.suprimentosEm }] : []),
  ];
  const lidas = partes.flatMap((p) => (p.em === null ? [] : [{ nome: p.nome, em: new Date(p.em) }]));
  if (lidas.length === 0) return { pendente: true, texto: "Ainda não lida", detalhe: null };

  const ultima = lidas.reduce((a, b) => (a.em > b.em ? a : b)).em;
  const falta = partes.filter((p) => p.em === null).map((p) => p.nome);
  if (falta.length > 0) return { pendente: true, texto: `Falta ler ${falta.join(", ")}`, detalhe: `O resto foi lido ${quandoFoi(ultima, agora, "em ")}` };

  const antigas = lidas.filter((p) => hojeEmSaoPaulo(p.em) < hojeEmSaoPaulo(ultima));
  return {
    pendente: false,
    texto: `Lida ${quandoFoi(ultima, agora, "em ")}`,
    detalhe: antigas.length > 0 ? antigas.map((p) => `${maiuscula(p.nome)} de ${formatDateBR(hojeEmSaoPaulo(p.em))}`).join(", ") : null,
  };
}

/** O que já veio do ERP para a obra. Lançamento zerado é dito com todas as letras: é o que deixa os painéis dela vazios. */
export function oQueVeio(o: ObraVinculada): string | null {
  if (o.contasEm === null && o.lancamentos + o.compras + o.itens === 0) return null;
  return [
    o.lancamentos === 0 ? "Nenhum lançamento" : contar(o.lancamentos, "lançamento", "lançamentos"),
    o.compras > 0 && contar(o.compras, "pedido ou contrato em aberto", "pedidos e contratos em aberto"),
    o.itens > 0 && contar(o.itens, "item do orçamento", "itens do orçamento"),
  ]
    .filter(Boolean)
    .join(", ");
}

const TRES_HORAS = 3 * 60 * 60 * 1000;

/** A sincronização na fila ou rodando agora. A que ficou presa há horas não conta: a tela não espera por ela. */
export function emAndamento(execucoes: readonly { status: SyncStatus; criadaEm: string }[], agora: Date = new Date()): "executando" | "enfileirada" | null {
  const vivas = execucoes.filter((e) => agora.getTime() - new Date(e.criadaEm).getTime() < TRES_HORAS).map((e) => e.status);
  return vivas.includes("executando") ? "executando" : vivas.includes("enfileirada") ? "enfileirada" : null;
}

/** As mensagens que só mudam no número ou no nome do pedido ou contrato ficam numa linha só, com as parecidas atrás dela. */
export function agruparParecidas(mensagens: readonly string[]): { msg: string; parecidas: string[] }[] {
  const grupos = new Map<string, { msg: string; parecidas: string[] }>();
  for (const bruta of mensagens) {
    const msg = bruta.replace(/\b\d{4}-\d{2}-\d{2}\b/g, (data) => formatDateBR(data) ?? data);
    const chave = msg.replace(/\b(Pedido|Contrato) [^:]+:/, "$1:").replace(/\d+/g, "#");
    const grupo = grupos.get(chave);
    if (grupo) grupo.parecidas.push(msg);
    else grupos.set(chave, { msg, parecidas: [] });
  }
  return [...grupos.values()];
}
