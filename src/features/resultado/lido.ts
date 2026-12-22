import { hojeEmSaoPaulo, somarDias } from "@/features/dashboards/periodo";
import { formatDateBR } from "@/lib/dates";

const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "numeric", minute: "2-digit" });

/**
 * "Sienge lido hoje, 7h40": quem decide pelo número precisa saber de quando ele é. Só o Sienge sincroniza
 * hoje; quando outro ERP entrar, o nome dele vem junto com o instante.
 */
export function textoDaLeitura(lidoEm: Date | null, agora: Date = new Date()): string | null {
  if (!lidoEm) return null;
  const dia = hojeEmSaoPaulo(lidoEm);
  const hoje = hojeEmSaoPaulo(agora);
  const quando = dia === hoje ? "hoje" : dia === somarDias(hoje, -1) ? "ontem" : `em ${formatDateBR(dia)}`;
  return `Sienge lido ${quando}, ${hora.format(lidoEm).replace(":", "h")}`;
}
