import { Document, Page, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { ReactNode } from "react";
import { FAIXAS_VENCIMENTO, rotuloDaColuna } from "@/features/dashboards/faixas";
import { acimaDoOrcado } from "@/features/resultado/calculos";
import { PARTE_DO_ORCADO } from "@/features/resultado/components/barra-do-orcado";
import { type BarraDeInsumo, type LinhaDoQuadro, PARTES_DO_INSUMO, barrasDeInsumo, maiorBarra, orcadoPorEtapa, quadroFinanceiro, quadroTecnico } from "@/features/rgo/calculos";
import { type Foto, fotoCompleta } from "@/features/rgo/foto";
import type { RgoDoMes } from "@/features/rgo/queries";
import { type Unidade, nomeDoMes, numerosDoRetrato, observacoesDoRgo, semEtapaAcima, situacaoDoRgo, textoDaMudanca, textoDoExcesso, textoDoPrazo, textoDoValor, unidadeDoRgo } from "@/features/rgo/textos";
import { formatDateBR } from "@/lib/dates";
import { formatBRL, formatDecimalBR } from "@/lib/money";
import { formatPct } from "@/lib/percent";
import type { MetaRelatorio } from "./meta";
import { COR, Rodape, Tabela, s, texto } from "./pdf-componentes";

const NEGRITO = { fontFamily: "Helvetica-Bold" } as const;
const ALTURA_DAS_COLUNAS = 78;

/** O RGO de um mês em A4 em pé: os mesmos quadros e gráficos da tela, na mesma ordem. */
export async function gerarRgoPdf(r: RgoDoMes, hoje: string, meta: MetaRelatorio): Promise<Buffer> {
  const { foto, fechamento } = r;
  const tecnico = quadroTecnico(r.mes, foto, r.anterior);
  const financeiro = quadroFinanceiro(foto, r.anterior);
  const unidade = unidadeDoRgo();

  const documento = (
    <Document title={meta.titulo} author={meta.usuario} creator="EVCO" producer="EVCO" language="pt-BR">
      <Page size="A4" style={s.pagina}>
        <Text style={s.titulo}>{meta.titulo}</Text>
        <Text style={[NEGRITO, { marginTop: 3 }]}>{texto(meta.filtros.map((f) => f.valor).join(", "))}</Text>
        <Text style={s.subtitulo}>{situacaoDoRgo(r, hoje)}</Text>
        {fotoCompleta(foto) && (
          <View>
            {textoDoPrazo(foto) && <Text style={s.subtitulo}>{texto(textoDoPrazo(foto)!)}</Text>}
            <View style={s.kpis}>
              {numerosDoRetrato(foto).map((n) => (
                <View key={n.rotulo} style={s.kpi}>
                  <Text style={s.kpiRotulo}>{n.rotulo}</Text>
                  <Text style={[s.kpiValor, n.alerta ? { color: COR.alerta } : {}]}>{texto(n.valor)}</Text>
                  {n.detalhe && <Text style={s.kpiRotulo}>{texto(n.detalhe)}</Text>}
                </View>
              ))}
            </View>
          </View>
        )}

        <View style={[s.par, { gap: 22 }]}>
          <View style={s.coluna}>
            <Text style={s.secao}>Gestão técnica</Text>
            <Quadro linhas={tecnico} r={r} unidade={unidade} />
            <Titulo nota={unidade.rotulo}>Comprometido por tipo de insumo</Titulo>
            <Insumos barras={barrasDeInsumo(foto)} unidade={unidade} />
            <Titulo>Acima do orçado</Titulo>
            <AcimaDoOrcado foto={foto} />
          </View>
          <View style={s.coluna}>
            <Text style={s.secao}>Gestão financeira</Text>
            <Quadro linhas={financeiro} r={r} unidade={unidade} />
            <Titulo nota={`em dias a partir de ${formatDateBR(foto.ate)}`}>A pagar por prazo</Titulo>
            <Prazos prazos={foto.prazos} />
          </View>
        </View>

        {foto.etapas.length > 0 && (
          <View>
            <Titulo nota="R$">Orçado x comprometido</Titulo>
            <Tabela
              compacta
              colunas={[
                { titulo: "Etapa", largura: 3.4 },
                { titulo: "Orçado", largura: 1.8, direita: true },
                { titulo: "Comprometido", largura: 1.8, direita: true },
                { titulo: "Do orçado", largura: 1.4, direita: true },
              ]}
              linhas={orcadoPorEtapa(foto).map((e) => [
                texto(e.nome),
                e.orcado > 0 ? formatDecimalBR(e.orcado) : "-",
                formatDecimalBR(e.comprometido),
                e.doOrcado === null ? "-" : formatPct(e.doOrcado, 1),
              ])}
            />
          </View>
        )}

        {(foto.apropriacao && (foto.apropriacao.semEtapa !== 0 || foto.apropriacao.semItem !== 0)) || foto.suprimentos ? (
          <View style={[s.par, { gap: 22, marginTop: 8 }]}>
            {foto.apropriacao && (foto.apropriacao.semEtapa !== 0 || foto.apropriacao.semItem !== 0) && (
              <View style={s.coluna}>
                <Titulo>Apropriação incompleta</Titulo>
                {foto.apropriacao.semEtapa !== 0 && <Text>{texto(`Custo sem etapa do orçamento: ${formatBRL(foto.apropriacao.semEtapa)}`)}</Text>}
                {foto.apropriacao.semItem !== 0 && <Text>{texto(`Custo sem item do orçamento: ${formatBRL(foto.apropriacao.semItem)}`)}</Text>}
              </View>
            )}
            {foto.suprimentos && (
              <View style={s.coluna}>
                <Titulo>Suprimentos</Titulo>
                <Text>{texto(`Solicitado: ${formatBRL(foto.suprimentos.solicitado)}`)}</Text>
                <Text>{texto(`Pedidos a entregar: ${formatBRL(foto.suprimentos.pedidos.falta)}`)}</Text>
                <Text>{texto(`Contratos a medir: ${formatBRL(foto.suprimentos.contratos.falta)}`)}</Text>
                <Text>{texto(`Entra no comprometido: ${formatBRL(foto.suprimentos.entra)}`)}</Text>
              </View>
            )}
          </View>
        ) : null}

        {fechamento?.comentario && (
          <View>
            <Titulo>Comentário da obra</Titulo>
            {/* lineHeight se mede pelo fontSize do próprio texto: sem ele aqui, vale o tamanho padrão da biblioteca. */}
            <Text style={{ fontSize: 8.5, lineHeight: 1.35 }}>{texto(fechamento.comentario)}</Text>
          </View>
        )}
        <View style={{ marginTop: 12, paddingTop: 6, borderTopWidth: 0.5, borderTopColor: COR.linha }} wrap={false}>
          {observacoesDoRgo(r).map((o) => (
            <Text key={o} style={[s.nota, { marginBottom: 2 }]}>
              {texto(o)}
            </Text>
          ))}
        </View>
        <Rodape meta={meta} />
      </Page>
    </Document>
  );
  return renderToBuffer(documento);
}

function Titulo({ nota, children }: { nota?: string; children: string }) {
  return (
    <Text style={[NEGRITO, { fontSize: 9, marginTop: 12, marginBottom: 4 }]} minPresenceAhead={30}>
      {children}
      {nota && <Text style={{ fontFamily: "Helvetica", fontSize: 7, color: COR.suave }}>{`   ${nota}`}</Text>}
    </Text>
  );
}

function Quadro({ linhas, r, unidade }: { linhas: LinhaDoQuadro[]; r: RgoDoMes; unidade: Unidade }) {
  const celulas = (l: LinhaDoQuadro): ReactNode[] => [
    <Text key="rotulo">
      {l.rotulo}
      {l.nota && <Text style={{ fontFamily: "Helvetica", fontSize: 7, color: COR.suave }}>{`\n${texto(l.nota)}`}</Text>}
    </Text>,
    ...(r.anterior ? [<Text key="antes" style={{ fontFamily: "Helvetica", color: COR.suave }}>{textoDoValor(l, l.anterior, unidade)}</Text>] : []),
    l.atual === null && l.falta ? (
      <Text key="mes" style={{ color: COR.suave }}>{l.falta}</Text>
    ) : (
      <Text key="mes" style={[NEGRITO, l.alerta ? { color: COR.alerta } : {}]}>{textoDoValor(l, l.atual, unidade)}</Text>
    ),
    ...(r.anterior ? [<Text key="mudou" style={{ fontFamily: "Helvetica" }}>{textoDaMudanca(l, unidade)}</Text>] : []),
  ];
  const fechamento = linhas.find((l) => l.total);
  return (
    <Tabela
      compacta
      colunas={[
        { titulo: unidade.rotulo, largura: 3.3 },
        ...(r.anterior ? [{ titulo: nomeDoMes(r.anterior.mes), largura: 1.9, direita: true }] : []),
        { titulo: nomeDoMes(r.mes), largura: 1.9, direita: true },
        ...(r.anterior ? [{ titulo: "No mês", largura: 2.1, direita: true }] : []),
      ]}
      linhas={linhas.filter((l) => !l.total).map(celulas)}
      total={fechamento && celulas(fechamento)}
    />
  );
}

function Insumos({ barras, unidade }: { barras: BarraDeInsumo[]; unidade: Unidade }) {
  if (barras.length === 0) return <Text style={s.nota}>Nada pago, a pagar nem comprado até o fim do mês.</Text>;
  const maior = maiorBarra(barras);
  return (
    <View>
      {barras.map((b) => (
        <View key={b.chave} style={{ marginBottom: 5 }} wrap={false}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text>{b.nome}</Text>
            <Text style={NEGRITO}>{unidade.texto(b.valor)}</Text>
          </View>
          <View style={{ flexDirection: "row", height: 6, marginTop: 1.5 }}>
            {PARTES_DO_INSUMO.filter(([, parte]) => b[parte] > 0).map(([cor, parte]) => (
              <View key={parte} style={{ width: `${(b[parte] / maior) * 100}%`, backgroundColor: COR[cor] }} />
            ))}
          </View>
        </View>
      ))}
      <Legenda itens={PARTES_DO_INSUMO.filter(([, parte]) => barras.some((b) => b[parte] > 0)).map(([cor]) => [COR[cor], PARTE_DO_ORCADO[cor]])} />
    </View>
  );
}

function AcimaDoOrcado({ foto }: { foto: Foto }) {
  const etapas = acimaDoOrcado(foto.etapas);
  if (etapas.length === 0) return <Text style={s.nota}>{semEtapaAcima(foto)}</Text>;
  return (
    <View>
      {etapas.map((e) => (
        <View key={`${e.natureza}:${e.etapaId}`} style={[s.tr, { justifyContent: "space-between", paddingHorizontal: 0, paddingVertical: 2 }]} wrap={false}>
          <Text style={{ flexShrink: 1, paddingRight: 8 }}>{texto(e.nome)}</Text>
          <Text style={[NEGRITO, { color: COR.alerta }]}>{texto(textoDoExcesso(e))}</Text>
        </View>
      ))}
    </View>
  );
}

function Prazos({ prazos }: { prazos: Foto["prazos"] }) {
  const colunas = prazos.faixas.map((f) => ({ ...f, total: f.comNota + f.previsao, rotulo: rotuloDaColuna({ faixa: f.faixa, rotulo: FAIXAS_VENCIMENTO.find((x) => x.id === f.faixa)!.rotulo }) }));
  const maior = Math.max(1, ...colunas.map((c) => Math.max(0, c.comNota) + Math.max(0, c.previsao)));
  const altura = (valor: number) => (Math.max(0, valor) / maior) * ALTURA_DAS_COLUNAS;
  return (
    <View>
      {colunas.some((c) => c.comNota !== 0 || c.previsao !== 0) ? (
        <View wrap={false}>
          <View style={{ flexDirection: "row", alignItems: "flex-end", borderBottomWidth: 1, borderBottomColor: COR.tinta }}>
            {colunas.map((c) => (
              <View key={c.faixa} style={[s.coluna, { alignItems: "center" }]}>
                <Text style={{ fontSize: 6, marginBottom: 2 }}>{c.total === 0 ? "0,00" : texto(formatDecimalBR(c.total))}</Text>
                <View style={{ width: "62%", height: altura(c.previsao), backgroundColor: c.faixa === "vencidas" ? COR.alerta : COR.previsao }} />
                <View style={{ width: "62%", height: altura(c.comNota), backgroundColor: c.faixa === "vencidas" ? COR.alerta : COR.aPagar }} />
              </View>
            ))}
          </View>
          <View style={{ flexDirection: "row", marginTop: 2 }}>
            {colunas.map((c) => (
              <Text key={c.faixa} style={[s.coluna, { textAlign: "center", fontSize: 6.5, color: COR.suave }]}>
                {c.rotulo}
              </Text>
            ))}
          </View>
          <Legenda itens={[[COR.aPagar, "Com nota"], [COR.previsao, "Previsão, sem nota"]]} />
        </View>
      ) : (
        <Text style={s.nota}>Nenhuma conta a pagar com vencimento marcado.</Text>
      )}
      {prazos.semVencimento !== 0 && <Text style={[s.nota, { marginTop: 4 }]}>{texto(`Fora do gráfico: ${formatBRL(prazos.semVencimento)} sem data de vencimento.`)}</Text>}
    </View>
  );
}

function Legenda({ itens }: { itens: [cor: string, nome: string][] }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 4 }}>
      {itens.map(([cor, nome]) => (
        <View key={nome} style={{ flexDirection: "row", alignItems: "center", marginRight: 10, marginBottom: 2 }}>
          <View style={{ width: 7, height: 7, backgroundColor: cor, marginRight: 3 }} />
          <Text style={{ fontSize: 7, color: COR.suave }}>{nome}</Text>
        </View>
      ))}
    </View>
  );
}
