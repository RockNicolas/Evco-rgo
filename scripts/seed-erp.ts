/**
 * Obra de demonstração com o detalhe que o Sienge entrega: unidades construtivas, itens do orçamento na
 * EDT, títulos com parcelas, a apropriação de cada parcela e as baixas que não são pagamento. Pura e
 * determinística, como seed-data.ts.
 */
import type { CategoriaGrupo, CustoNatureza } from "../src/lib/domain";
import { ratear } from "../src/lib/rateio";
import { type AvancoSeed, type LancamentoSeed, type ObraSeed, type OrcamentoSeed, curvaS, hashTexto, prng, reais, somaDias, somaMeses } from "./seed-data";

export const UNIDADES = [
  { codigo: "1/1", nome: "Torre A", peso: 42 },
  { codigo: "1/2", nome: "Torre B", peso: 38 },
  { codigo: "1/3", nome: "Garagem e área comum", peso: 20 },
] as const;

/** Nome, peso no orçamento, unidade de medida e quanto passou (0,18 = 18% acima do orçado). */
type Item = [nome: string, peso: number, medida: string, desvio?: number];
/** Itens que o mesmo fornecedor atende: saem no mesmo título. */
type Frente = { fornecedor: string; grupo: CategoriaGrupo; parcelas: number; itens: Item[] };
/** `janela`: quando a etapa acontece, em fração do prazo da obra. */
type Etapa = { nome: string; natureza: CustoNatureza; janela: [number, number]; frentes: Frente[] };

export const EDT: Etapa[] = [
  {
    nome: "Serviços preliminares", natureza: "direto", janela: [0, 0.1],
    frentes: [{ fornecedor: "Terraplenagem Oeste", grupo: "servicos", parcelas: 1, itens: [["Limpeza e terraplenagem", 1.9, "m³"], ["Locação da obra", 0.4, "m²"], ["Tapumes e ligações provisórias", 0.7, "vb", 0.05]] }],
  },
  {
    nome: "Fundação", natureza: "direto", janela: [0.05, 0.25],
    frentes: [
      { fornecedor: "Fundações Planalto", grupo: "servicos", parcelas: 2, itens: [["Estaca hélice contínua", 5.4, "m", 0.19], ["Escavação de blocos", 0.9, "m³", 0.08]] },
      { fornecedor: "Concreteira Mix", grupo: "material", parcelas: 2, itens: [["Concreto de blocos e baldrames", 2.6, "m³", 0.04]] },
      { fornecedor: "Impermeabiliza Sul", grupo: "servicos", parcelas: 1, itens: [["Impermeabilização da fundação", 0.8, "m²"]] },
    ],
  },
  {
    nome: "Estrutura", natureza: "direto", janela: [0.18, 0.58],
    frentes: [
      { fornecedor: "Concreteira Mix", grupo: "material", parcelas: 3, itens: [["Concreto usinado fck 30", 8.1, "m³", 0.02], ["Bombeamento de concreto", 0.9, "m³"]] },
      { fornecedor: "Aços do Vale", grupo: "material", parcelas: 3, itens: [["Aço CA-50 cortado e dobrado", 8.6, "kg", -0.03]] },
      { fornecedor: "Formas e Escoras Lima", grupo: "maquinas_equipamentos", parcelas: 1, itens: [["Formas de madeira", 3.8, "m²"], ["Escoramento metálico", 1.6, "mês"]] },
      { fornecedor: "Empreiteira Santos", grupo: "mao_obra_direta", parcelas: 1, itens: [["Montagem de formas e armação", 5.2, "m²", 0.01]] },
    ],
  },
  {
    nome: "Alvenaria e vedação", natureza: "direto", janela: [0.34, 0.68],
    frentes: [
      { fornecedor: "Cerâmica Boa Vista", grupo: "material", parcelas: 2, itens: [["Bloco cerâmico de vedação", 3.4, "m²"], ["Argamassa de assentamento", 1.1, "m³"]] },
      { fornecedor: "Equipe Alvenaria Lima", grupo: "mao_obra_direta", parcelas: 1, itens: [["Assentamento de alvenaria", 3.1, "m²"]] },
    ],
  },
  {
    nome: "Instalações", natureza: "direto", janela: [0.38, 0.86],
    frentes: [
      { fornecedor: "Instaladora Volt", grupo: "servicos", parcelas: 2, itens: [["Instalações elétricas", 5.1, "pt"], ["Rede de dados e interfone", 0.9, "pt"]] },
      { fornecedor: "Hidráulica Norte", grupo: "servicos", parcelas: 2, itens: [["Água fria e quente", 3.2, "pt"], ["Esgoto e águas pluviais", 2, "pt"], ["Combate a incêndio", 1.1, "vb"]] },
      { fornecedor: "Elevadores Ápice", grupo: "maquinas_equipamentos", parcelas: 1, itens: [["Elevadores", 3.6, "un"]] },
    ],
  },
  {
    nome: "Revestimento e fachada", natureza: "direto", janela: [0.54, 0.86],
    frentes: [{ fornecedor: "Revestimentos Alvorada", grupo: "servicos", parcelas: 2, itens: [["Reboco interno", 3.9, "m²"], ["Contrapiso", 1.8, "m²"], ["Fachada", 4.6, "m²"]] }],
  },
  {
    nome: "Esquadrias", natureza: "direto", janela: [0.6, 0.88],
    frentes: [{ fornecedor: "Alumínio Serrano", grupo: "material", parcelas: 3, itens: [["Janelas de alumínio", 3.3, "un"], ["Portas de madeira", 1.4, "un"], ["Guarda-corpo", 1, "m"]] }],
  },
  {
    nome: "Pintura e acabamento", natureza: "direto", janela: [0.72, 1],
    frentes: [
      { fornecedor: "Pisos Monte Claro", grupo: "material", parcelas: 3, itens: [["Piso e revestimento cerâmico", 4.1, "m²"], ["Louças e metais", 2.2, "un"]] },
      { fornecedor: "Pinturas Horizonte Azul", grupo: "servicos", parcelas: 1, itens: [["Pintura interna e externa", 3.4, "m²"]] },
    ],
  },
  {
    nome: "Administração local", natureza: "indireto", janela: [0, 1],
    frentes: [
      { fornecedor: "Folha da engenharia", grupo: "mao_obra_indireta", parcelas: 1, itens: [["Equipe de engenharia", 4.7, "mês", 0.03], ["Mestre e encarregados", 1.9, "mês"]] },
      { fornecedor: "Vigilância Sentinela", grupo: "servicos", parcelas: 1, itens: [["Vigilância do canteiro", 1.1, "mês"]] },
      { fornecedor: "Gruas Paulista", grupo: "maquinas_equipamentos", parcelas: 1, itens: [["Grua e cremalheira", 1.8, "mês"]] },
    ],
  },
  {
    nome: "Despesas da obra", natureza: "despesa", janela: [0, 1],
    frentes: [
      { fornecedor: "Projetos Estruturais Lins", grupo: "servicos", parcelas: 1, itens: [["Projetos e consultorias", 1.5, "vb"]] },
      { fornecedor: "Seguradora Atlântica", grupo: "outros", parcelas: 1, itens: [["Seguros e taxas", 1.2, "vb", 0.06]] },
      { fornecedor: "Água e energia", grupo: "outros", parcelas: 1, itens: [["Água e energia do canteiro", 0.7, "mês", 0.1]] },
    ],
  },
];

export type ItemSeed = {
  unidadeCodigo: string; unidadeNome: string; codigo: string; descricao: string; agrupador: boolean; unidadeMedida: string | null; valorOrcadoCentavos: number;
  planejadoBps: number | null; medidoBps: number | null; itemOrigem: string; idOrigem: string;
};
export type FatiaSeed = { unidadeCodigo: string; unidadeNome: string; itemCodigo: string; itemNome: string; percentualBps: number; valorCentavos: number };
export type LancamentoErpSeed = Omit<LancamentoSeed, "origem" | "idOrigem"> & { titulo: string; parcela: string; tipoBaixa: string | null; idOrigem: string; apropriacoes: FatiaSeed[] };
export type BaixaSeed = { titulo: string; parcela: string; tipoBaixa: string; dataBaixa: string; valorCentavos: number; contraparte: string; documento: string; idOrigem: string };

const dois = (n: number) => String(n).padStart(2, "0");
const tres = (n: number) => String(n).padStart(3, "0");
const limitar = (x: number) => Math.min(1, Math.max(0, x));

/** Gera a obra como ela estaria em `hoje`: o passado pago, o presente a pagar e os próximos meses em previsão. */
export function gerarObraErp(obra: ObraSeed, hoje: string) {
  const rnd = prng(hashTexto(obra.codigo));
  const centroDeCusto = "1";
  const mesesDecorridos = (Number(hoje.slice(0, 4)) - Number(obra.inicio.slice(0, 4))) * 12 + Number(hoje.slice(5, 7)) - Number(obra.inicio.slice(5, 7));
  const posicao = mesesDecorridos + Number(hoje.slice(8)) / 31;

  // ---------- orçamento: itens por unidade e o resumo por etapa e grupo ----------
  const linhas = EDT.flatMap((etapa, e) => {
    let n = 0;
    return etapa.frentes.flatMap((frente, f) =>
      frente.itens.map(([nome, peso, medida, desvio = 0]) => ({ etapa, codigoEtapa: dois(e + 1), f, frente, nome, peso, medida, desvio, codigo: `${dois(e + 1)}.${tres(++n)}` })),
    );
  }).flatMap((l) => UNIDADES.map((unidade) => ({ ...l, unidade })));
  const orcado = ratear(reais(obra.orcamentoReais), linhas.map((l) => l.peso * l.unidade.peso));

  const andamento = ([ini, fim]: [number, number], t: number) => limitar((t / obra.meses - ini) / (fim - ini));
  const itens: ItemSeed[] = [];
  UNIDADES.forEach((unidade, u) => {
    EDT.forEach((etapa, e) => {
      const base = { unidadeCodigo: unidade.codigo, unidadeNome: unidade.nome };
      const origem = String((u + 1) * 10_000 + (e + 1) * 100);
      itens.push({
        ...base, codigo: dois(e + 1), descricao: etapa.nome, agrupador: true, unidadeMedida: null, planejadoBps: null, medidoBps: null, itemOrigem: origem, idOrigem: `item:${centroDeCusto}:v1:${unidade.codigo}:${origem}`,
        valorOrcadoCentavos: linhas.reduce((s, l, i) => (l.unidade === unidade && l.etapa === etapa ? s + orcado[i]! : s), 0),
      });
    });
  });
  const itemOrigem = linhas.map((l, i) => String(100_000 + i));
  linhas.forEach((l, i) => {
    itens.push({
      unidadeCodigo: l.unidade.codigo, unidadeNome: l.unidade.nome, codigo: l.codigo, descricao: l.nome, agrupador: false, unidadeMedida: l.medida, valorOrcadoCentavos: orcado[i]!,
      planejadoBps: Math.round(andamento(l.etapa.janela, posicao) * 10_000),
      medidoBps: Math.round(andamento(l.etapa.janela, posicao * (1 - obra.atraso)) * 10_000),
      itemOrigem: itemOrigem[i]!, idOrigem: `item:${centroDeCusto}:v1:${l.unidade.codigo}:${itemOrigem[i]}`,
    });
  });
  const resumo = new Map<string, OrcamentoSeed>();
  linhas.forEach((l, i) => {
    const chave = `${l.codigoEtapa}:${l.frente.grupo}`;
    const atual = resumo.get(chave) ?? { etapaCodigo: l.codigoEtapa, categoriaGrupo: l.frente.grupo, valorCentavos: 0 };
    resumo.set(chave, { ...atual, valorCentavos: atual.valorCentavos + orcado[i]! });
  });

  // ---------- títulos, parcelas e apropriação ----------
  const lancamentos: LancamentoErpSeed[] = [];
  const baixas: BaixaSeed[] = [];
  let titulo = 41_200;
  const doTitulo = (t: string, p: number, destino: string, grupo: string) => `out:${t}/${p}:${destino}:${centroDeCusto}:${grupo}`;

  EDT.forEach((etapa, e) => {
    const inicio = etapa.janela[0] * obra.meses;
    const fim = etapa.janela[1] * obra.meses;
    for (let k = Math.floor(inicio); k < Math.ceil(fim) && k <= mesesDecorridos + 4; k++) {
      const parteDoMes = (Math.min(k + 1, fim) - Math.max(k, inicio)) / (fim - inicio);
      if (parteDoMes <= 0.001) continue;
      const mes = somaMeses(obra.inicio, k);
      etapa.frentes.forEach((frente, f) => {
        const alvos = linhas.map((l, i) => ({ l, i })).filter(({ l }) => l.etapa === etapa && l.f === f);
        const valores = alvos.map(({ l, i }) => Math.round(orcado[i]! * parteDoMes * (1 + l.desvio) * (0.9 + rnd() * 0.2)));
        const total = valores.reduce((s, v) => s + v, 0);
        const emissao = `${mes}-${dois(2 + Math.floor(rnd() * 24))}`;
        const isPrevisao = emissao > hoje;
        const numero = String(++titulo);
        const documento = isPrevisao ? "PREV" : `NF ${2_000 + Math.floor(rnd() * 7_900)}`;
        const quantas = isPrevisao ? 1 : frente.parcelas;
        const pesos = ratear(10_000, valores);

        ratear(total, Array.from({ length: quantas }, () => 1)).forEach((valorCentavos, p) => {
          if (valorCentavos <= 0) return;
          const vencimento = somaDias(emissao, frente.grupo === "mao_obra_indireta" ? 5 : 28 * (p + 1));
          // De vez em quando uma conta recente fica para trás: é o que a tela de contas a pagar precisa mostrar.
          const esquecida = vencimento < hoje && vencimento >= somaDias(hoje, -12) && rnd() < 0.3;
          const paga = !isPrevisao && vencimento < hoje && !esquecida;
          const fatias = ratear(valorCentavos, valores);
          lancamentos.push({
            etapaCodigo: dois(e + 1), categoriaGrupo: frente.grupo, tipo: "custo", situacao: paga ? "realizado" : "a_realizar", classe: "operacional", isPrevisao, valorCentavos,
            dataCompetencia: emissao, dataVencimento: vencimento, dataLiquidacao: paga ? vencimento : null, contraparte: frente.fornecedor, documento, descricao: `${etapa.nome}, ${mes}`,
            titulo: numero, parcela: String(p + 1), tipoBaixa: paga ? "Pagamento" : null, idOrigem: doTitulo(numero, p + 1, paga ? "p1" : "saldo", frente.grupo),
            apropriacoes: alvos.flatMap(({ l, i }, j) =>
              fatias[j] === 0 ? [] : [{ unidadeCodigo: l.unidade.codigo, unidadeNome: l.unidade.nome, itemCodigo: itemOrigem[i]!, itemNome: l.nome, percentualBps: pesos[j]!, valorCentavos: fatias[j]! }],
            ),
          });
        });

        // A previsão que existia antes de a nota chegar sai por substituição: nem pagamento, nem custo novo.
        if (!isPrevisao && f === 0 && k >= mesesDecorridos - 2) {
          const prev = String(30_000 + titulo);
          baixas.push({ titulo: prev, parcela: "1", tipoBaixa: "Substituição", dataBaixa: emissao, valorCentavos: Math.round(total * 0.98), contraparte: frente.fornecedor, documento: "PREV", idOrigem: `out:${prev}/1:b1:${centroDeCusto}` });
        }
      });
    }
  });

  const mesAtual = hoje.slice(0, 7);
  const antesDeHoje = (dia: number) => (`${mesAtual}-${dois(dia)}` < hoje ? `${mesAtual}-${dois(dia)}` : somaDias(hoje, -1));
  baixas.push(
    { titulo: "29871", parcela: "2", tipoBaixa: "Cancelamento", dataBaixa: antesDeHoje(9), valorCentavos: reais(14_300), contraparte: "Locamax Equipamentos", documento: "NF 5512", idOrigem: `out:29871/2:b1:${centroDeCusto}` },
    { titulo: "40988", parcela: "1", tipoBaixa: "Abatimento de adiantamento", dataBaixa: antesDeHoje(4), valorCentavos: reais(38_000), contraparte: "Elevadores Ápice", documento: "NF 3307", idOrigem: `out:40988/1:b1:${centroDeCusto}` },
  );

  // Lançados direto no financeiro, sem apropriação: aparecem como custo sem etapa.
  for (let i = 1; i <= 4; i++) {
    const dia = somaDias(hoje, -35 * i);
    if (dia < `${obra.inicio}-01`) break;
    const numero = String(++titulo);
    lancamentos.push({
      etapaCodigo: null, categoriaGrupo: "servicos", tipo: "custo", situacao: "realizado", classe: "operacional", isPrevisao: false, valorCentavos: reais(2_400 + Math.floor(rnd() * 60) * 100),
      dataCompetencia: dia, dataVencimento: dia, dataLiquidacao: dia, contraparte: "Transportes Estrela", documento: `CT ${700 + i}`, descricao: "Frete avulso",
      titulo: numero, parcela: "1", tipoBaixa: "Pagamento", idOrigem: doTitulo(numero, 1, "p1", "servicos"), apropriacoes: [],
    });
  }

  // ---------- receitas: parcelas das vendas todo mês e o saldo na entrega ----------
  const ateAgora = 0.41 / Math.max(1, mesesDecorridos + 1);
  for (let k = 0; k <= mesesDecorridos + 4; k++) {
    const recebe = `${somaMeses(obra.inicio, k)}-15`;
    const futuro = recebe >= hoje;
    const numero = String(8_000 + k);
    lancamentos.push({
      etapaCodigo: null, categoriaGrupo: "receita", tipo: "receita", situacao: futuro ? "a_realizar" : "realizado", classe: "operacional", isPrevisao: false,
      valorCentavos: reais(Math.round(obra.receitaReais * ateAgora * (futuro ? 0.5 : 0.95 + rnd() * 0.1))),
      dataCompetencia: recebe, dataVencimento: recebe, dataLiquidacao: futuro ? null : recebe, contraparte: "Carteira de compradores", documento: `CR ${numero}`, descricao: `Parcelas das vendas, ${recebe.slice(0, 7)}`,
      titulo: numero, parcela: "1", tipoBaixa: futuro ? null : "Recebimento", idOrigem: `inc:${numero}/1:${futuro ? "saldo" : "p1"}:${centroDeCusto}:receita`, apropriacoes: [],
    });
  }

  // ---------- avanço físico ----------
  const avanco: AvancoSeed[] = [];
  for (const tipo of ["planejado", "realizado"] as const) {
    let antes = 0;
    for (let k = 0; k < (tipo === "planejado" ? obra.meses : mesesDecorridos); k++) {
      const acum = curvaS(((k + 1) / obra.meses) * (tipo === "planejado" ? 1 : 1 - obra.atraso * (0.8 + rnd() * 0.2)));
      const pctAcumBps = Math.max(antes, Math.round(acum * 10_000));
      avanco.push({ competencia: `${somaMeses(obra.inicio, k)}-01`, tipo, pctMesBps: pctAcumBps - antes, pctAcumBps });
      antes = pctAcumBps;
    }
  }

  return { etapas: EDT.map((e, i) => ({ codigo: dois(i + 1), nome: e.nome, natureza: e.natureza })), itens, orcamento: [...resumo.values()], lancamentos, baixas, avanco };
}
