/**
 * Obra de demonstração com o detalhe que o Sienge entrega: unidades construtivas, itens do orçamento na
 * EDT, títulos com parcelas, a apropriação de cada parcela, as baixas que não são pagamento e os pedidos,
 * contratos, medições e solicitações em aberto. Pura e determinística, como seed-data.ts.
 */
import type { CategoriaGrupo, CompraSituacao, CompromissoTipo, CustoNatureza } from "../src/lib/domain";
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

/**
 * Compras em aberto, com um caso de cada situação que a tela Suprimentos precisa explicar. O que falta sai dos
 * próprios títulos da obra: do contrato, o contratado menos as notas; do pedido com previsão, a previsão dele.
 */
type Compra = {
  tipo: CompromissoTipo; numero: string; fornecedor: string; itens: string[]; objeto?: string;
  /** Fração do orçado dos itens que foi contratada. */
  contratado?: number;
  /** O pedido tem no contas a pagar a enésima previsão do fornecedor. `entregue`: parte que já chegou. */
  previsao?: number; entregue?: number;
  situacao?: CompraSituacao;
  /** Entrega marcada para tantos dias depois de hoje; negativo = atrasada. */
  prazo?: number;
  /** Faturamento direto: o valor já está neste contrato. */
  doContrato?: string;
  /** As notas pagas são adiantamento; a única medição é a que ele quitou. */
  adiantado?: boolean;
  /** Contrato com uma medição que ainda não virou título, em fração do que falta. */
  aLiberar?: number;
  aditivo?: number;
};

const COMPRAS: Compra[] = [
  { tipo: "pedido", numero: "PC 1182", fornecedor: "Concreteira Mix", itens: ["Concreto usinado fck 30", "Bombeamento de concreto"], previsao: 1, entregue: 0.38, prazo: 9 },
  { tipo: "pedido", numero: "PC 1188", fornecedor: "Formas e Escoras Lima", itens: ["Escoramento metálico"], previsao: 1, entregue: 0.55, prazo: -6 },
  { tipo: "pedido", numero: "PC 1190", fornecedor: "Aços do Vale", itens: ["Aço CA-50 cortado e dobrado"], previsao: 1, entregue: 0.42, prazo: 15 },
  { tipo: "pedido", numero: "PC 1197", fornecedor: "Blocos Itatiba", itens: ["Bloco cerâmico de vedação"], contratado: 0.1, prazo: 20 },
  { tipo: "pedido", numero: "PC 1201", fornecedor: "Cabos e Quadros Paulínia", itens: ["Instalações elétricas"], objeto: "Cabos, eletrodutos e quadros", contratado: 0.19, doContrato: "CT 23", prazo: 24 },
  { tipo: "pedido", numero: "PC 1206", fornecedor: "Portas Araucária", itens: ["Portas de madeira"], contratado: 0.8, prazo: 48 },
  { tipo: "pedido", numero: "PC 1209", fornecedor: "Alumínio Serrano", itens: ["Janelas de alumínio"], contratado: 0.98, prazo: 62 },
  { tipo: "pedido", numero: "PC 1212", fornecedor: "Pisos Monte Claro", itens: ["Piso e revestimento cerâmico"], contratado: 0.46, situacao: "a_autorizar", prazo: 90 },
  { tipo: "pedido", numero: "PC 1215", fornecedor: "Metais Bandeirante", itens: ["Louças e metais"], contratado: 0.9, prazo: 75 },
  { tipo: "contrato", numero: "CT 9", fornecedor: "Gruas Paulista", itens: ["Grua e cremalheira"], objeto: "Locação de grua e cremalheira", contratado: 0.98 },
  { tipo: "contrato", numero: "CT 14", fornecedor: "Empreiteira Santos", itens: ["Montagem de formas e armação"], contratado: 1.01, aditivo: 0.04 },
  { tipo: "contrato", numero: "CT 21", fornecedor: "Equipe Alvenaria Lima", itens: ["Assentamento de alvenaria"], contratado: 0.98 },
  { tipo: "contrato", numero: "CT 23", fornecedor: "Instaladora Volt", itens: ["Instalações elétricas", "Rede de dados e interfone"], objeto: "Instalações elétricas e de dados", contratado: 0.95, aLiberar: 0.09 },
  { tipo: "contrato", numero: "CT 24", fornecedor: "Hidráulica Norte", itens: ["Água fria e quente", "Esgoto e águas pluviais", "Combate a incêndio"], objeto: "Instalações hidráulicas e de incêndio", contratado: 0.94 },
  { tipo: "contrato", numero: "CT 26", fornecedor: "Elevadores Ápice", itens: ["Elevadores"], objeto: "Fornecimento e montagem de elevadores", contratado: 0.96, adiantado: true },
  { tipo: "contrato", numero: "CT 27", fornecedor: "Revestimentos Alvorada", itens: ["Reboco interno", "Contrapiso", "Fachada"], objeto: "Mão de obra de reboco, contrapiso e fachada", contratado: 0.58 },
];

/**
 * Módulo do ERP que gerou o título. O de contrato vem das medições e a nota de um pedido, do recebimento. A previsão
 * sem pedido foi lançada à mão no contas a pagar: a do Alumínio Serrano, que tem um pedido em aberto, é a que a tela
 * pede para conferir.
 */
const moduloDe = (fornecedor: string, isPrevisao: boolean): string => {
  const compra = COMPRAS.find((c) => c.fornecedor === fornecedor);
  if (compra?.tipo === "contrato") return "ME";
  return compra && !isPrevisao ? "AC" : "CP";
};
const ehAdiantado = (fornecedor: string): boolean => COMPRAS.some((c) => c.fornecedor === fornecedor && c.adiantado);
/** Código do fornecedor no ERP: o mesmo nos títulos, pedidos e contratos. */
const credorDe = (fornecedor: string): string => String(5_000 + (hashTexto(fornecedor) % 4_000));

const SOLICITACOES: { numero: string; descricao: string; quantidade: number; unidadeMedida: string; estimadoReais: number | null; situacao: CompraSituacao }[] = [
  { numero: "448", descricao: "Porcelanato retificado 60 x 60 cm", quantidade: 1_250, unidadeMedida: "m²", estimadoReais: 96_000, situacao: "a_autorizar" },
  { numero: "451", descricao: "Tinta acrílica premium, balde de 18 litros", quantidade: 105, unidadeMedida: "un", estimadoReais: 38_000, situacao: "a_autorizar" },
  { numero: "452", descricao: "Quadro de distribuição, 40 disjuntores", quantidade: 34, unidadeMedida: "un", estimadoReais: 41_000, situacao: "autorizado" },
  { numero: "455", descricao: "Minigrua, locação mensal", quantidade: 4, unidadeMedida: "mês", estimadoReais: 22_000, situacao: "a_autorizar" },
  { numero: "457", descricao: "Luvas, botas e óculos de proteção", quantidade: 180, unidadeMedida: "kit", estimadoReais: null, situacao: "autorizado" },
];

export type ItemSeed = {
  unidadeCodigo: string; unidadeNome: string; codigo: string; descricao: string; agrupador: boolean; unidadeMedida: string | null; valorOrcadoCentavos: number;
  planejadoBps: number | null; medidoBps: number | null; itemOrigem: string; idOrigem: string;
};
export type FatiaSeed = { unidadeCodigo: string; unidadeNome: string; itemCodigo: string; itemNome: string; percentualBps: number; valorCentavos: number };
export type LancamentoErpSeed = Omit<LancamentoSeed, "origem" | "idOrigem"> & { titulo: string; parcela: string; tipoBaixa: string | null; credorOrigem: string; moduloOrigem: string; idOrigem: string; apropriacoes: FatiaSeed[] };
export type BaixaSeed = { titulo: string; parcela: string; tipoBaixa: string; dataBaixa: string; valorCentavos: number; contraparte: string; credorOrigem: string; documento: string; idOrigem: string };
export type CompromissoSeed = {
  tipo: CompromissoTipo; idOrigem: string; numero: string; fornecedorOrigem: string; fornecedor: string; descricao: string; data: string; prazo: string; situacao: CompraSituacao; iniciado: boolean; atrasado: boolean;
  valorCentavos: number; saldoCentavos: number; aLiberarCentavos: number; tituloPrevisao: string | null; contrato: string | null; aditivos: number; aditivosCentavos: number;
  apropriacoes: { unidadeCodigo: string; unidadeNome: string; itemCodigo: string; saldoCentavos: number }[];
  medicoes: { numero: number; data: string; vencimento: string; valorCentavos: number; aLiberarCentavos: number; situacao: CompraSituacao; finalizada: boolean; titulos: string[] | null }[];
};
export type SolicitacaoSeed = { idOrigem: string; numero: string; item: number; descricao: string; quantidade: number; unidadeMedida: string; estimadoCentavos: number | null; situacao: CompraSituacao };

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
            titulo: numero, parcela: String(p + 1), idOrigem: doTitulo(numero, p + 1, paga ? "p1" : "saldo", frente.grupo),
            // O elevador é pago antes de chegar: adiantamento, que depois sai do saldo do contrato.
            tipoBaixa: !paga ? null : ehAdiantado(frente.fornecedor) ? "Adiantamento" : "Pagamento", credorOrigem: credorDe(frente.fornecedor), moduloOrigem: moduloDe(frente.fornecedor, isPrevisao),
            apropriacoes: alvos.flatMap(({ l, i }, j) =>
              fatias[j] === 0 ? [] : [{ unidadeCodigo: l.unidade.codigo, unidadeNome: l.unidade.nome, itemCodigo: itemOrigem[i]!, itemNome: l.nome, percentualBps: pesos[j]!, valorCentavos: fatias[j]! }],
            ),
          });
        });

        // A previsão que existia antes de a nota chegar sai por substituição: nem pagamento, nem custo novo.
        if (!isPrevisao && f === 0 && k >= mesesDecorridos - 2) {
          const prev = String(30_000 + titulo);
          baixas.push({ titulo: prev, parcela: "1", tipoBaixa: "Substituição", dataBaixa: emissao, valorCentavos: Math.round(total * 0.98), contraparte: frente.fornecedor, credorOrigem: credorDe(frente.fornecedor), documento: "PREV", idOrigem: `out:${prev}/1:b1:${centroDeCusto}` });
        }
      });
    }
  });

  const mesAtual = hoje.slice(0, 7);
  const antesDeHoje = (dia: number) => (`${mesAtual}-${dois(dia)}` < hoje ? `${mesAtual}-${dois(dia)}` : somaDias(hoje, -1));
  baixas.push(
    { titulo: "29871", parcela: "2", tipoBaixa: "Cancelamento", dataBaixa: antesDeHoje(9), valorCentavos: reais(14_300), contraparte: "Locamax Equipamentos", credorOrigem: credorDe("Locamax Equipamentos"), documento: "NF 5512", idOrigem: `out:29871/2:b1:${centroDeCusto}` },
    { titulo: "40988", parcela: "1", tipoBaixa: "Abatimento de adiantamento", dataBaixa: antesDeHoje(4), valorCentavos: reais(38_000), contraparte: "Elevadores Ápice", credorOrigem: credorDe("Elevadores Ápice"), documento: "NF 3307", idOrigem: `out:40988/1:b1:${centroDeCusto}` },
  );

  // Lançados direto no financeiro, sem apropriação: aparecem como custo sem etapa.
  for (let i = 1; i <= 4; i++) {
    const dia = somaDias(hoje, -35 * i);
    if (dia < `${obra.inicio}-01`) break;
    const numero = String(++titulo);
    lancamentos.push({
      etapaCodigo: null, categoriaGrupo: "servicos", tipo: "custo", situacao: "realizado", classe: "operacional", isPrevisao: false, valorCentavos: reais(2_400 + Math.floor(rnd() * 60) * 100),
      dataCompetencia: dia, dataVencimento: dia, dataLiquidacao: dia, contraparte: "Transportes Estrela", documento: `CT ${700 + i}`, descricao: "Frete avulso",
      titulo: numero, parcela: "1", tipoBaixa: "Pagamento", credorOrigem: credorDe("Transportes Estrela"), moduloOrigem: "CP", idOrigem: doTitulo(numero, 1, "p1", "servicos"), apropriacoes: [],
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
      titulo: numero, parcela: "1", tipoBaixa: futuro ? null : "Recebimento", credorOrigem: "1", moduloOrigem: "CR", idOrigem: `inc:${numero}/1:${futuro ? "saldo" : "p1"}:${centroDeCusto}:receita`, apropriacoes: [],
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

  // ---------- pedidos, contratos, medições e solicitações ----------
  const compromissos = COMPRAS.map((c, i): CompromissoSeed => {
    const itensDela = linhas.map((l, k) => ({ l, k })).filter(({ l }) => c.itens.includes(l.nome));
    const codigos = new Set(itensDela.map(({ k }) => itemOrigem[k]!));
    const doFornecedor = lancamentos.filter((l) => l.tipo === "custo" && l.contraparte === c.fornecedor && l.apropriacoes.some((a) => codigos.has(a.itemCodigo)));
    const nosItens = (l: LancamentoErpSeed) => l.apropriacoes.filter((a) => codigos.has(a.itemCodigo)).reduce((s, a) => s + a.valorCentavos, 0);

    // Cada nota do fornecedor é uma medição do contrato (ou uma entrega do pedido) que já virou título.
    const notas = Map.groupBy(doFornecedor.filter((l) => !l.isPrevisao), (l) => l.titulo);
    const medida = { aLiberarCentavos: 0, situacao: "autorizado" as const, finalizada: true };
    const medicoes: CompromissoSeed["medicoes"] = c.adiantado
      ? baixas.filter((b) => b.contraparte === c.fornecedor && b.tipoBaixa === "Abatimento de adiantamento").map((b, k) => ({ ...medida, numero: k + 1, data: b.dataBaixa, vencimento: b.dataBaixa, valorCentavos: b.valorCentavos, titulos: [b.titulo] }))
      : [...notas].map(([numero, parcelas], k) => ({ ...medida, numero: k + 1, data: parcelas[0]!.dataCompetencia, vencimento: parcelas[0]!.dataVencimento!, valorCentavos: parcelas.reduce((s, l) => s + nosItens(l), 0), titulos: [numero] }));
    const feito = medicoes.reduce((s, m) => s + m.valorCentavos, 0);

    const previsao = c.previsao === undefined ? undefined : doFornecedor.filter((l) => l.isPrevisao)[c.previsao - 1];
    if (previsao) previsao.moduloOrigem = "AC"; // esta foi o pedido que gerou
    const contratado = Math.round(itensDela.reduce((s, { k }) => s + orcado[k]!, 0) * (c.contratado ?? 0));
    const saldoCentavos = c.previsao === undefined ? Math.max(0, contratado - feito) : previsao ? nosItens(previsao) : 0;
    const valorCentavos = c.previsao === undefined ? contratado : Math.round(saldoCentavos / (1 - (c.entregue ?? 0)));

    const aLiberarCentavos = Math.round(saldoCentavos * (c.aLiberar ?? 0));
    if (aLiberarCentavos > 0) medicoes.push({ numero: medicoes.length + 1, data: somaDias(hoje, -3), vencimento: somaDias(hoje, 27), valorCentavos: aLiberarCentavos, aLiberarCentavos, situacao: "a_autorizar", finalizada: false, titulos: null });
    const partes = ratear(saldoCentavos, itensDela.map(({ k }) => orcado[k]!));
    const nomes = [...new Set(itensDela.map(({ l }) => l.nome))];
    return {
      tipo: c.tipo, idOrigem: c.tipo === "pedido" ? `ped:${c.numero.slice(3)}` : `con:${c.numero.replace(" ", "/")}:${centroDeCusto}`, numero: c.numero, fornecedorOrigem: credorDe(c.fornecedor), fornecedor: c.fornecedor, descricao: c.objeto ?? nomes.join(", "),
      data: c.tipo === "contrato" ? (medicoes[0] ? somaDias(medicoes[0].data, -25) : somaDias(hoje, -20 - i)) : somaDias(hoje, -70 + i * 6), prazo: c.tipo === "contrato" ? `${somaMeses(obra.inicio, obra.meses)}-01` : somaDias(hoje, c.prazo ?? 30),
      situacao: c.situacao ?? "autorizado", iniciado: valorCentavos > saldoCentavos, atrasado: (c.prazo ?? 0) < 0, valorCentavos, saldoCentavos, aLiberarCentavos,
      tituloPrevisao: previsao?.titulo ?? null, contrato: c.tipo === "contrato" ? c.numero.replace(" ", "/") : (c.doContrato?.replace(" ", "/") ?? null),
      aditivos: c.aditivo ? 1 : 0, aditivosCentavos: Math.round(valorCentavos * (c.aditivo ?? 0)),
      apropriacoes: itensDela.flatMap(({ l, k }, j) => (partes[j] ? [{ unidadeCodigo: l.unidade.codigo, unidadeNome: l.unidade.nome, itemCodigo: itemOrigem[k]!, saldoCentavos: partes[j]! }] : [])),
      medicoes: c.tipo === "contrato" ? medicoes : [],
    };
  }).filter((c) => c.saldoCentavos > 0);
  const solicitacoes = SOLICITACOES.map(({ estimadoReais, ...s }): SolicitacaoSeed => ({ ...s, item: 1, idOrigem: `sol:${s.numero}/1`, estimadoCentavos: estimadoReais === null ? null : reais(estimadoReais) }));

  return { etapas: EDT.map((e, i) => ({ codigo: dois(i + 1), nome: e.nome, natureza: e.natureza })), itens, orcamento: [...resumo.values()], lancamentos, baixas, avanco, compromissos, solicitacoes };
}
