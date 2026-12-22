import { z } from "zod";
import { FAIXAS_VENCIMENTO } from "@/features/dashboards/faixas";
import { CATEGORIA_GRUPOS, CUSTO_NATUREZAS, OBRA_STATUS } from "@/lib/domain";

const centavos = z.number().int();
const bps = z.number().int();
const mes = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

const compras = z.object({
  quantidade: z.number().int(),
  falta: centavos,
  atrasados: z.number().int(),
});

/** Números da versão 1: o que o RGO mostrou até o fechamento passar a guardar o retrato da obra. */
const fotoV1Schema = z.object({
  /** Último dia que conta: o fim do mês ou, no mês em andamento, o dia da leitura. */
  ate: z.iso.date(),
  /** O mesmo formato das outras telas (`LinhaEtapa`), com o nome que a etapa tinha no dia. */
  etapas: z.array(
    z.object({
      etapaId: z.uuid().nullable(),
      codigo: z.string().nullable(),
      nome: z.string(),
      natureza: z.enum(CUSTO_NATUREZAS),
      orcado: centavos,
      pago: centavos,
      aPagar: centavos,
      previsao: centavos,
      pedidos: centavos,
    }),
  ),
  /** Pago e a pagar por tipo de insumo. Pedido e contrato não têm tipo: só aparecem nas etapas. */
  insumos: z.array(z.object({ grupo: z.enum(CATEGORIA_GRUPOS), pago: centavos, aPagar: centavos, previsao: centavos })),
  /** A pagar por prazo, contado a partir de `ate`. */
  prazos: z.object({
    faixas: z.array(z.object({ faixa: z.enum(FAIXAS_VENCIMENTO.map((f) => f.id)), comNota: centavos, previsao: centavos })),
    semVencimento: centavos,
  }),
  /** O dinheiro que entrou e saiu, fora as contas pagas (que estão nas etapas). Acumulado até `ate`. */
  caixa: z.object({
    recebido: centavos,
    aportes: centavos,
    adiantamentos: centavos,
    devolucao: centavos,
    /** false = nenhuma receita lançada: só com os custos, o saldo acusaria falta de dinheiro. */
    temEntrada: z.boolean(),
  }),
  /** A última medição até o mês, com o previsto do mesmo mês. Sem medição nenhuma, só o previsto do mês. */
  fisico: z.object({ mes, executado: bps.nullable(), previsto: bps.nullable() }).nullable(),
  /** false = a obra não traz pedidos nem contratos: o comprometido é só o pago e o a pagar. */
  comPedidos: z.boolean(),
  /** Última leitura do ERP antes da foto. */
  erpLidoEm: z.iso.datetime().nullable(),
});

/** Retrato da obra no dia da foto: datas, receita, apropriação e suprimentos. */
const retratoSchema = z.object({
  obra: z.object({
    dataInicio: z.iso.date().nullable(),
    dataFimPrevista: z.iso.date().nullable(),
    status: z.enum(OBRA_STATUS),
  }),
  receita: z.object({
    contratada: centavos.nullable(),
    recebida: centavos,
    aReceber: centavos,
  }),
  apropriacao: z.object({
    /** Comprometido sem etapa do orçamento. */
    semEtapa: centavos,
    /** Custo (pago e a pagar) sem item do orçamento. */
    semItem: centavos,
  }),
  /** null = a obra não traz pedidos nem contratos. */
  suprimentos: z
    .object({
      solicitado: centavos,
      pedidos: compras,
      contratos: compras,
      entra: centavos,
    })
    .nullable(),
});

/** Todos os números do RGO de um mês. No mês aberto é refeita a cada leitura; no fechado é a que ficou guardada. */
export const fotoSchema = fotoV1Schema.merge(retratoSchema.partial());

export type Foto = z.infer<typeof fotoSchema>;
export type FotoV2 = z.infer<typeof fotoV1Schema> & z.infer<typeof retratoSchema>;

export const fotoCompleta = (f: Foto): f is FotoV2 => f.obra !== undefined && f.receita !== undefined && f.apropriacao !== undefined && f.suprimentos !== undefined;

/**
 * O que fica no banco quando o mês é fechado. As fotos guardadas não são refeitas: mudar o formato ou o sentido de
 * um campo pede uma `versao` nova, sem deixar de ler a antiga como ela foi guardada.
 */
export const guardadoSchema = z.union([
  z.object({
    versao: z.literal(1),
    foto: fotoV1Schema,
    /** Só no primeiro fechamento da obra: o mês anterior não tem foto própria, e uma conta atrasada mudaria a comparação. */
    anterior: z.object({ mes, foto: fotoV1Schema }).nullable(),
  }),
  z.object({
    versao: z.literal(2),
    foto: fotoV1Schema.merge(retratoSchema),
    anterior: z.object({ mes, foto: fotoSchema }).nullable(),
  }),
]);

export type Guardado = z.infer<typeof guardadoSchema>;
