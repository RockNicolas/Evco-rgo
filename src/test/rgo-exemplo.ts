import { type Pedaco, montarFoto } from "@/features/rgo/calculos";
import type { RgoDoMes } from "@/features/rgo/queries";

const etapa = (n: number, codigo: string, nome: string) => ({ etapaId: `${String(n).repeat(8)}-1111-4111-8111-111111111111`, codigo, nome, natureza: "direto" as const, grupo: "material" as const, vencimento: null });
const FUNDACAO = etapa(1, "01", "Fundação");
const ESTRUTURA = etapa(2, "02", "Estrutura");
const CAIXA = { etapaId: null, codigo: null, nome: null, natureza: null, grupo: null, vencimento: null };

const foto = (ate: string, executado: number, previsto: number, pedacos: Pedaco[]) =>
  montarFoto({ ate, pedacos, fisico: { mes: ate.slice(0, 7), executado, previsto }, comPedidos: true, erpLidoEm: new Date("2026-12-04T10:40:00Z") }).foto;

const orcado: Pedaco[] = [
  { ...FUNDACAO, parte: "orcado", grupo: null, valor: 1_000_000_00 },
  { ...ESTRUTURA, parte: "orcado", grupo: null, valor: 4_000_000_00 },
];

/** Um RGO de novembro já fechado, com outubro fechado antes. A Fundação passou 10% do orçado. */
export function rgoExemplo(outros: Partial<RgoDoMes> = {}): RgoDoMes {
  return {
    obra: {
      id: "33333333-3333-4333-8333-333333333333",
      codigo: "OB-1",
      nome: "Edifício Horizonte",
      status: "ativa",
      empresaId: "44444444-4444-4444-8444-444444444444",
      empresaNome: "Construtora Exemplo",
      dataInicio: "2026-03-01",
      dataFimPrevista: "2027-12-31",
      receitaContratadaCentavos: 6_000_000_00,
      erpLidoEm: new Date("2026-12-21T10:40:00Z"),
      suprimentosLidoEm: new Date("2026-12-21T10:40:00Z"),
    },
    meses: [
      { mes: "2026-10", fechado: true },
      { mes: "2026-11", fechado: true },
      { mes: "2026-12", fechado: false },
    ],
    mes: "2026-11",
    fechamento: { mes: "2026-11", em: new Date("2026-12-04T13:00:00Z"), por: "Marina Alves", comentario: "A estrutura chegou ao sétimo pavimento.\nA chuva parou a concretagem por seis dias." },
    foto: {
      ...foto("2026-11-30", 4800, 5260, [
        ...orcado,
        { ...FUNDACAO, parte: "pago", valor: 1_100_000_00 },
        { ...ESTRUTURA, parte: "pago", grupo: "servicos", valor: 400_000_00 },
        { ...ESTRUTURA, parte: "nota", valor: 300_000_00, vencimento: "2026-12-20" },
        { ...ESTRUTURA, parte: "previsao", grupo: "servicos", valor: 200_000_00, vencimento: "2027-01-20" },
        { ...ESTRUTURA, parte: "previsao", valor: 50_000_00 }, // sem vencimento
        { ...ESTRUTURA, parte: "pedidos", grupo: null, valor: 700_000_00 },
        { ...CAIXA, parte: "recebido", valor: 1_900_000_00 },
      ]),
      obra: { dataInicio: "2026-03-01", dataFimPrevista: "2027-12-31", status: "ativa" },
      receita: { contratada: 6_000_000_00, recebida: 1_900_000_00, aReceber: 4_100_000_00 },
      apropriacao: { semEtapa: 0, semItem: 0 },
      suprimentos: { solicitado: 80_000_00, pedidos: { quantidade: 2, falta: 400_000_00, atrasados: 1 }, contratos: { quantidade: 1, falta: 300_000_00, atrasados: 0 }, entra: 700_000_00 },
    },
    depois: 0,
    anterior: {
      mes: "2026-10",
      fechado: true,
      foto: {
        ...foto("2026-10-31", 4400, 4700, [...orcado, { ...FUNDACAO, parte: "pago", valor: 1_000_000_00 }, { ...ESTRUTURA, parte: "pedidos", grupo: null, valor: 900_000_00 }, { ...CAIXA, parte: "recebido", valor: 1_500_000_00 }]),
        obra: { dataInicio: "2026-03-01", dataFimPrevista: "2027-12-31", status: "ativa" },
        receita: { contratada: 6_000_000_00, recebida: 1_500_000_00, aReceber: 4_500_000_00 },
        apropriacao: { semEtapa: 0, semItem: 0 },
        suprimentos: { solicitado: 50_000_00, pedidos: { quantidade: 2, falta: 500_000_00, atrasados: 0 }, contratos: { quantidade: 1, falta: 400_000_00, atrasados: 0 }, entra: 900_000_00 },
      },
    },
    aFechar: null,
    podeReabrir: true,
    ...outros,
  };
}
