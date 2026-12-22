import { hojeEmSaoPaulo, somarDias } from "@/features/dashboards/periodo";
import { formatDateBR } from "@/lib/dates";

const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "numeric", minute: "2-digit" });

/**
 * "Sienge lido hoje, 7h40": quem decide pelo número precisa saber de quando ele é. Só o Sienge sincroniza
 * hoje; quando outro ERP entrar, o nome dele vem junto com o instante. `agora` null = sempre com a data, para o
 * que vai ser lido em outro dia (arquivo, mês fechado).
 */
export function textoDaLeitura(lidoEm: Date | null, agora: Date | null = new Date()): string | null {
  if (!lidoEm) return null;
  const dia = hojeEmSaoPaulo(lidoEm);
  const hoje = agora && hojeEmSaoPaulo(agora);
  const quando = dia === hoje ? "hoje" : hoje && dia === somarDias(hoje, -1) ? "ontem" : `em ${formatDateBR(dia)}`;
  return `Sienge lido ${quando}, ${hora.format(lidoEm).replace(":", "h")}`;
}

/**
 * O que entra no comprometido, dito do mesmo jeito em todas as telas e planilhas. A obra que não traz pedidos nem
 * contratos (planilha, ou ERP sem essa leitura) mostra um comprometido menor do que o real: a tela precisa avisar.
 */
export function oQueEhComprometido(obras: readonly { suprimentosLidoEm: Date | null }[]): string {
  const sem = obras.filter((o) => o.suprimentosLidoEm === null).length;
  if (sem === obras.length) return `Comprometido é o que já foi pago mais o que está a pagar. ${sem === 1 ? "Esta obra não traz" : "Estas obras não trazem"} pedidos nem contratos.`;
  const tudo = "Comprometido é o que já foi pago, o que está a pagar e o que falta entregar ou medir dos pedidos e contratos.";
  return sem === 0 ? tudo : `${tudo} ${sem === 1 ? "1 obra não traz pedidos nem contratos: nela" : `${sem} obras não trazem pedidos nem contratos: nelas`}, é só o pago e o a pagar.`;
}
