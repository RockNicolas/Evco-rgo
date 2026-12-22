import ExcelJS from "exceljs";
import { FAIXAS_VENCIMENTO } from "@/features/dashboards/faixas";
import { somar } from "@/features/resultado/calculos";
import { type LinhaDoQuadro, barrasDeInsumo, quadroFinanceiro, quadroTecnico } from "@/features/rgo/calculos";
import { fotoCompleta } from "@/features/rgo/foto";
import type { RgoDoMes } from "@/features/rgo/queries";
import { nomeDoMes, numerosDoRetrato, observacoesDoRgo, situacaoDoRgo, textoDoPrazo } from "@/features/rgo/textos";
import { formatDateBR } from "@/lib/dates";
import { type MetaRelatorio, textoGeradoEm } from "./meta";
import { abaPorEtapa } from "./orcamento-xlsx";
import { type ColunaPlanilha, FMT, IMPRESSAO, abaTabela, fracao, linhaDeTotais, pintarCabecalho, reais } from "./xlsx-comum";

const SUAVE = { color: { argb: "FF6B7280" } };
const ALERTA = { bold: true, color: { argb: "FFAD3B0F" } };
/** Quanto mudou no mês, com o sinal. Diminuir não é alerta: sem vermelho. */
const MUDANCA = { dinheiro: '+"R$" #,##0.00;-"R$" #,##0.00;"R$" #,##0.00', pct: '+0.0" pontos";-0.0" pontos";0.0" pontos"' };

const dinheiro = (titulo: string, chave: string): ColunaPlanilha => ({ titulo, chave, largura: 20, formato: FMT.dinheiro });

/** Um quadro do RGO: os valores cheios, em reais, e a diferença como fórmula. No primeiro mês da obra, só o mês. */
function quadro(ws: ExcelJS.Worksheet, titulo: string, linhas: readonly LinhaDoQuadro[], r: RgoDoMes) {
  ws.addRow([]);
  const antes = r.anterior ? [nomeDoMes(r.anterior.mes)] : [];
  pintarCabecalho(ws.addRow([titulo, ...antes, nomeDoMes(r.mes), ...(r.anterior ? ["No mês"] : []), "Observação"]));
  for (const l of linhas) {
    const pct = l.tipo === "pct";
    const valor = (v: number | null) => (v === null ? null : pct ? fracao(v) : reais(v));
    const nota = l.atual === null ? l.falta : l.nota;
    const linha = ws.addRow([l.rotulo, ...(r.anterior ? [valor(l.anterior)] : []), valor(l.atual), ...(r.anterior ? [null] : []), nota]);
    const colunaDoMes = r.anterior ? 3 : 2;
    linha.eachCell((celula, n) => {
      if (n > 1 && n <= colunaDoMes) celula.numFmt = pct ? "0.0%" : FMT.dinheiro;
    });
    if (l.noMes !== null) {
      const diferenca = `C${linha.number}-B${linha.number}`;
      const celula = linha.getCell(4);
      celula.value = pct ? { formula: `(${diferenca})*100`, result: l.noMes / 100 } : { formula: diferenca, result: reais(l.noMes) };
      celula.numFmt = MUDANCA[l.tipo];
    }
    if (l.total) linha.font = { bold: true };
    linha.getCell(colunaDoMes).font = l.alerta ? ALERTA : { bold: true };
    linha.getCell(r.anterior ? 5 : 3).alignment = { indent: 1 };
    if (l.total) linha.eachCell((c) => (c.border = { top: { style: "thin" } }));
  }
}

/** O RGO de um mês: a primeira aba é o relatório como na tela; as outras abrem as somas dele. */
export async function gerarRgoXlsx(r: RgoDoMes, hoje: string, meta: MetaRelatorio): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "EVCO";
  wb.created = meta.geradoEm;
  wb.title = meta.titulo;
  const { foto, fechamento } = r;
  const total = somar(foto.etapas);

  const ws = wb.addWorksheet("RGO", { pageSetup: IMPRESSAO });
  ws.columns = [{ width: 30 }, { width: 20 }, { width: 20 }, { width: 20 }, { width: 34 }];
  ws.addRow([meta.titulo]).font = { bold: true, size: 14 };
  ws.addRow([meta.filtros.map((f) => f.valor).join(", ")]).font = { bold: true };
  ws.addRow([situacaoDoRgo(r, hoje)]).font = SUAVE;
  ws.addRow([`Gerado em ${textoGeradoEm(meta)} por ${meta.usuario}`]).font = SUAVE;
  if (fotoCompleta(foto)) {
    const prazo = textoDoPrazo(foto);
    if (prazo) ws.addRow([prazo]).font = SUAVE;
    ws.addRow([]);
    pintarCabecalho(ws.addRow(["Retrato da obra", "Valor", "Observação"]));
    for (const n of numerosDoRetrato(foto)) ws.addRow([n.rotulo, n.valor, n.detalhe ?? ""]);
  }
  quadro(ws, "Gestão técnica", quadroTecnico(r.mes, foto, r.anterior), r);
  quadro(ws, "Gestão financeira", quadroFinanceiro(foto, r.anterior), r);

  if (fechamento?.comentario) {
    ws.addRow([]);
    ws.addRow(["Comentário da obra"]).font = { bold: true };
    const linha = ws.addRow([fechamento.comentario]);
    ws.mergeCells(linha.number, 1, linha.number, 5);
    linha.getCell(1).alignment = { wrapText: true, vertical: "top" };
    // O Excel não ajusta sozinho a altura de células unidas.
    linha.height = 15 * fechamento.comentario.split("\n").reduce((n, t) => n + Math.max(1, Math.ceil(t.length / 115)), 0);
  }
  ws.addRow([]);
  for (const o of observacoesDoRgo(r)) ws.addRow([o]).font = { italic: true, ...SUAVE };

  abaPorEtapa(wb, foto.etapas, total);

  if (foto.apropriacao || foto.suprimentos) {
    const extra = abaTabela(wb, "Apropriação e suprimentos", [
      { titulo: "Item", chave: "item", largura: 42 },
      dinheiro("Valor", "valor"),
      { titulo: "Observação", chave: "nota", largura: 36 },
    ]);
    if (foto.apropriacao) {
      extra.addRow({ item: "Custo sem etapa do orçamento", valor: reais(foto.apropriacao.semEtapa) });
      extra.addRow({ item: "Custo sem item do orçamento", valor: reais(foto.apropriacao.semItem) });
    }
    if (foto.suprimentos) {
      extra.addRow({ item: "Solicitado", valor: reais(foto.suprimentos.solicitado), nota: "ainda não é compromisso" });
      extra.addRow({ item: "Pedidos a entregar", valor: reais(foto.suprimentos.pedidos.falta), nota: `${foto.suprimentos.pedidos.quantidade} pedido(s), ${foto.suprimentos.pedidos.atrasados} atrasado(s)` });
      extra.addRow({ item: "Contratos a medir", valor: reais(foto.suprimentos.contratos.falta), nota: `${foto.suprimentos.contratos.quantidade} contrato(s), ${foto.suprimentos.contratos.atrasados} atrasado(s)` });
      extra.addRow({ item: "Entra no comprometido", valor: reais(foto.suprimentos.entra) });
    }
  }

  const barras = barrasDeInsumo(foto);
  const insumos = abaTabela(wb, "Por tipo de insumo", [
    { titulo: "Tipo de insumo", chave: "nome", largura: 30 },
    dinheiro("Pago", "pago"),
    dinheiro("A pagar com nota", "comNota"),
    dinheiro("Previsão, sem nota", "previsao"),
    dinheiro("Pedidos e contratos", "pedidos"),
    dinheiro("Comprometido", "valor"),
  ]);
  for (const b of barras) insumos.addRow({ nome: b.nome, pago: reais(b.pago), comNota: reais(b.comNota), previsao: reais(b.previsao), pedidos: reais(b.pedidos), valor: reais(b.valor) });
  if (barras.length > 0) {
    const soma = (chave: "pago" | "comNota" | "previsao" | "pedidos" | "valor") => ({ chave, total: reais(barras.reduce((s, b) => s + b[chave], 0)) });
    linhaDeTotais(insumos, 2, barras.length + 1, [soma("pago"), soma("comNota"), soma("previsao"), soma("pedidos"), soma("valor")], { chave: "nome", texto: "Total" });
  }

  const prazos = abaTabela(wb, "A pagar por prazo", [
    { titulo: `Prazo, a partir de ${formatDateBR(foto.ate)}`, chave: "prazo", largura: 32 },
    dinheiro("Com nota", "comNota"),
    dinheiro("Previsão, sem nota", "previsao"),
    dinheiro("Total", "total"),
  ]);
  const comNota = total.aPagar - total.previsao;
  const nasFaixas = foto.prazos.faixas.reduce((s, f) => ({ comNota: s.comNota + f.comNota, previsao: s.previsao + f.previsao }), { comNota: 0, previsao: 0 });
  const linhas = [
    ...foto.prazos.faixas.map((f) => ({ ...f, prazo: FAIXAS_VENCIMENTO.find((x) => x.id === f.faixa)!.rotulo as string })),
    { prazo: "Sem data de vencimento", comNota: comNota - nasFaixas.comNota, previsao: total.previsao - nasFaixas.previsao },
  ];
  for (const l of linhas) prazos.addRow({ prazo: l.prazo, comNota: reais(l.comNota), previsao: reais(l.previsao), total: reais(l.comNota + l.previsao) });
  linhaDeTotais(prazos, 2, linhas.length + 1, [{ chave: "comNota", total: reais(comNota) }, { chave: "previsao", total: reais(total.previsao) }, { chave: "total", total: reais(total.aPagar) }], { chave: "prazo", texto: "Total" });

  return Buffer.from(await wb.xlsx.writeBuffer());
}
