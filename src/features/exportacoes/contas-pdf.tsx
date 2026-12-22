import { Document, Page, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { explicarBaixa } from "@/features/contas/baixas";
import { nomeDoDocumento } from "@/features/resultado/components/composicao";
import { formatDateBR } from "@/lib/dates";
import { LANCAMENTO_CLASSE_LABEL } from "@/lib/domain";
import { formatBRL } from "@/lib/money";
import type { RelatorioContas } from "./contas";
import type { MetaRelatorio } from "./meta";
import { COR, type Col, GraficoBarras, Rodape, Tabela, s, texto } from "./pdf-componentes";

const COR_SERIE: Record<RelatorioContas["tela"], string[]> = { a_pagar: [COR.aPagar, COR.previsao], pagas: [COR.pago] };

const brl = (c: number) => texto(formatBRL(c));

/** Relatório de contas em A4 deitado: totais, quadro por prazo ou mês e a lista, com o cabeçalho em toda página. */
export async function gerarContasPdf(r: RelatorioContas, meta: MetaRelatorio): Promise<Buffer> {
  const aPagar = r.tela === "a_pagar";
  const variasObras = new Set(r.contas.map((c) => c.obraId)).size > 1;
  const [principais, extras] = [r.resumo.slice(0, 4), r.resumo.slice(4)];
  const colunas: Col[] = [
    { titulo: aPagar ? "Vencimento" : "Pago em", largura: 1.5 },
    { titulo: "Fornecedor", largura: 3.6 },
    { titulo: "Documento", largura: 2.6 },
    ...(variasObras ? [{ titulo: "Obra", largura: 1.3 }] : []),
    { titulo: "Referente a", largura: 3.8 },
    { titulo: "Etapa", largura: 2.6 },
    ...(aPagar ? [{ titulo: "Tipo", largura: 1.2 }] : []),
    { titulo: "Valor", largura: 2.1, direita: true },
  ];

  const documento = (
    <Document title={meta.titulo} author={meta.usuario} creator="EVCO" producer="EVCO" language="pt-BR">
      <Page size="A4" orientation="landscape" style={s.pagina}>
        <Text style={s.titulo}>{meta.titulo}</Text>
        <Text style={s.subtitulo}>{texto(meta.filtros.map((f) => `${f.rotulo}: ${f.valor}`).join("   "))}</Text>
        <View style={s.kpis}>
          {principais.map((k) => (
            <View key={k.rotulo} style={s.kpi}>
              <Text style={s.kpiRotulo}>{k.rotulo}</Text>
              <Text style={s.kpiValor}>{brl(k.valor)}</Text>
            </View>
          ))}
        </View>
        {extras.map((k) => (
          <Text key={k.rotulo} style={[s.nota, { marginTop: 4 }]}>
            {k.rotulo}: {brl(k.valor)}
          </Text>
        ))}

        <Text style={s.secao}>{r.quadro.titulo}</Text>
        <GraficoBarras
          pontos={r.quadro.linhas.map((l) => ({ rotulo: l.rotulo, valores: l.valores }))}
          series={r.quadro.series.map((nome, i) => ({ nome, cor: COR_SERIE[r.tela][i]! }))}
          altura={130}
          empilhar
          comTotal
        />

        <Text style={s.secao}>{r.filtroDaLista}</Text>
        <Tabela
          cabecalhoFixo
          compacta
          colunas={colunas}
          linhas={r.contas.map((c) => {
            const doc = nomeDoDocumento({ ...c, descricao: null });
            return [
              c.data ? formatDateBR(c.data) : "Sem data",
              c.contraparte ?? "Não informado",
              doc.detalhe ? `${doc.nome} (${doc.detalhe})` : doc.nome,
              ...(variasObras ? [c.obraCodigo] : []),
              `${c.referente}${c.outros > 0 ? ` e mais ${c.outros}` : ""}${c.classe === "operacional" ? "" : ` (${LANCAMENTO_CLASSE_LABEL[c.classe]})`}`,
              c.etapa ? `${c.etapa}${c.outrasEtapas > 0 ? ` e mais ${c.outrasEtapas}` : ""}` : "Sem etapa",
              ...(aPagar ? [c.isPrevisao ? "Previsão" : "Nota"] : []),
              brl(c.valor),
            ];
          })}
          total={r.contas.length > 0 ? ["Total", ...Array.from({ length: colunas.length - 2 }, () => ""), brl(r.soma)] : undefined}
          vazio="Nenhuma conta com esses filtros."
        />

        {r.foraDaSoma.length > 0 && (
          <View wrap={false}>
            <Text style={s.secao}>Fora da soma</Text>
            <Tabela
              compacta
              colunas={[{ titulo: "Baixa", largura: 3 }, { titulo: "Quantidade", largura: 1.2, direita: true }, { titulo: "Valor", largura: 2, direita: true }, { titulo: "Por quê", largura: 5 }]}
              linhas={r.foraDaSoma.map((b) => [b.tipo, String(b.quantidade), brl(b.valor), explicarBaixa(b.tipo)])}
            />
          </View>
        )}
        <View style={{ marginTop: 8 }}>
          {r.observacoes.map((o) => (
            <Text key={o} style={s.nota}>
              {o}
            </Text>
          ))}
        </View>
        <Rodape meta={meta} />
      </Page>
    </Document>
  );
  return renderToBuffer(documento);
}
