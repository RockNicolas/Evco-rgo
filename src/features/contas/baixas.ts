const semAcento = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Por que uma baixa do ERP não é pagamento, em uma frase curta. */
export function explicarBaixa(tipo: string): string {
  const t = semAcento(tipo);
  if (/adiantamento/.test(t)) return "O adiantamento já contou quando foi pago.";
  if (/substitui/.test(t)) return "A previsão deu lugar à nota, que entra como conta própria.";
  if (/cancel/.test(t)) return "O título foi cancelado.";
  if (/reparcel|renegoc/.test(t)) return "A dívida virou novas parcelas.";
  return "Quitou o título sem sair dinheiro.";
}
