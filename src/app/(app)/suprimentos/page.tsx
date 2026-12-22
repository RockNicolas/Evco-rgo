import Link from "next/link";
import { BarraDaTela } from "@/components/barra-da-tela";
import { PaginationLinks } from "@/components/pagination-links";
import { Bloco, Numeros } from "@/components/painel/bloco";
import { FiltroSelect, FormFiltros, SeletorDeObra } from "@/components/painel/filtros";
import { SemObra } from "@/components/painel/sem-obra";
import { requireContext } from "@/features/auth/session";
import { hojeEmSaoPaulo } from "@/features/dashboards/periodo";
import { SEM_ETAPA } from "@/features/resultado/constantes";
import { textoDaLeitura } from "@/features/resultado/lido";
import { Avisos } from "@/features/suprimentos/components/avisos";
import { ContaDoComprometido } from "@/features/suprimentos/components/conta";
import { ROTA, TabelaDeCompras } from "@/features/suprimentos/components/tabela-compras";
import { TabelaDeSolicitacoes } from "@/features/suprimentos/components/tabela-solicitacoes";
import { filtrosSuprimentosSchema } from "@/features/suprimentos/filtros";
import { type DadosDeSuprimentos, type Pagina, carregarSuprimentos } from "@/features/suprimentos/queries";
import { formatBRL, formatBRLCurto } from "@/lib/money";
import { umValorPorParam } from "@/lib/url";

export const metadata = { title: "Suprimentos — EVCO" };

export default async function SuprimentosPage({ searchParams }: PageProps<"/suprimentos">) {
  const ctx = await requireContext();
  const { obras, dados: d } = await carregarSuprimentos(ctx, filtrosSuprimentosSchema.parse(umValorPorParam(await searchParams)));
  const leitura = d ? textoDaLeitura(d.obra.suprimentosLidoEm) : null;

  return (
    <>
      <BarraDaTela titulo="Suprimentos" descricao="O que foi comprado e ainda não chegou, da solicitação à entrega ou à medição.">
        {obras.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <FormFiltros action={ROTA} rotulo="Filtros de suprimentos">
              <SeletorDeObra obras={obras} valor={d?.obra.id} />
              {d && d.unidades.length > 0 && (
                <FiltroSelect name="unidade" rotulo="Unidade" valor={d.filtros.unidade} opcoes={[{ value: "", label: "todas" }, ...d.unidades.map((u) => ({ value: u.codigo, label: u.nome }))]} />
              )}
              {d && d.etapas.length > 0 && (
                <FiltroSelect name="etapa" rotulo="Etapa" valor={d.filtros.etapa} opcoes={[{ value: "", label: "todas" }, ...d.etapas.map((e) => ({ value: e.id, label: e.nome })), { value: SEM_ETAPA, label: "sem etapa" }]} />
              )}
            </FormFiltros>
            {leitura && <span className="text-xs text-muted-foreground">{leitura}</span>}
          </div>
        )}
      </BarraDaTela>
      {!d ? <SemObra admin={ctx.isAdmin} temObras={obras.length > 0} rota={ROTA} /> : d.obra.suprimentosLidoEm === null ? <SemLeitura admin={ctx.isAdmin} /> : <Compras d={d} admin={ctx.isAdmin} />}
    </>
  );
}

const SemLeitura = ({ admin }: { admin: boolean }) => (
  <p className="rounded-md border bg-card px-4 py-6 text-sm text-muted-foreground">
    Esta obra não traz pedidos, contratos nem solicitações: eles vêm do Sienge.{" "}
    {admin && (
      <>
        Vincule a obra em <Link href="/admin/integracoes" className="underline underline-offset-4">Integrações</Link>, deixe ligada a leitura de pedidos e contratos e sincronize.
      </>
    )}
  </p>
);

const contar = (n: number, um: string, varios: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;

function Compras({ d, admin }: { d: DadosDeSuprimentos; admin: boolean }) {
  const hoje = hojeEmSaoPaulo();
  const { resumo: r, filtros: f, solicitacoes: s } = d;
  const filtrado = Boolean(f.unidade || f.etapa);
  const pagina = (lista: Pagina<unknown>) => (lista.pagina > 1 ? String(lista.pagina) : undefined);
  const params = { obra: d.obra.id, unidade: f.unidade, etapa: f.etapa, pedidos: pagina(d.pedidos), contratos: pagina(d.contratos), solicitacoes: pagina(s) };
  const paginas = (lista: Pagina<unknown>, param: "pedidos" | "contratos" | "solicitacoes") =>
    lista.totalPaginas > 1 && <PaginationLinks basePath={ROTA} params={params} pagina={lista.pagina} totalPaginas={lista.totalPaginas} total={lista.total} param={param} />;
  const vazio = (texto: string) => <p className="py-6 text-sm text-muted-foreground">{texto}{filtrado ? " neste filtro" : ""}.</p>;
  const tabela = { aberta: d.aberta, params, hoje, filtrado };

  return (
    <>
      <Numeros
        rotulo="Totais de suprimentos"
        itens={[
          { rotulo: "Solicitado", valor: formatBRLCurto(s.estimado), detalhe: `${filtrado ? "Na obra inteira. " : ""}Ainda não é compromisso` },
          {
            rotulo: "Pedidos a entregar",
            valor: formatBRLCurto(r.pedido.falta),
            detalhe: (
              <>
                {contar(r.pedido.quantidade, "pedido", "pedidos")}
                {r.pedido.atrasados > 0 && <span className="text-destructive">, {contar(r.pedido.atrasados, "atrasado", "atrasados")}</span>}
              </>
            ),
          },
          { rotulo: "Contratos a medir", valor: formatBRLCurto(r.contrato.falta), detalhe: contar(r.contrato.quantidade, "contrato", "contratos") },
          { rotulo: "Entra no comprometido", valor: formatBRLCurto(r.conta.entra), detalhe: "Sem repetir o que já está no contas a pagar" },
        ]}
      />

      <Avisos d={d} admin={admin} />

      {/* Lado a lado só quando cabem inteiras: depende da largura do conteúdo, com o menu aberto ou recolhido. */}
      <div className="@container grid gap-4">
        <div className="grid items-start gap-4 @5xl:grid-cols-2">
          <Bloco titulo="Pedidos de compra" nota="em reais, sem centavos">
            {d.pedidos.total === 0 ? vazio("Nenhum pedido a entregar") : <TabelaDeCompras tipo="pedido" lista={d.pedidos} resumo={r.pedido} {...tabela} />}
            {filtrado && d.pedidos.total > 0 && <p className="text-xs text-muted-foreground">Valor e entregue são do pedido inteiro. Falta é só a parte do filtro.</p>}
            {paginas(d.pedidos, "pedidos")}
          </Bloco>
          <Bloco titulo="Contratos" nota="em reais, sem centavos">
            {d.contratos.total === 0 ? vazio("Nenhum contrato a medir") : <TabelaDeCompras tipo="contrato" lista={d.contratos} resumo={r.contrato} {...tabela} />}
            {filtrado && d.contratos.total > 0 && <p className="text-xs text-muted-foreground">Valor e medido são do contrato inteiro. Falta é só a parte do filtro.</p>}
            {r.contrato.aLiberar > 0 && !filtrado && <p className="text-xs text-muted-foreground">Falta inclui {formatBRL(r.contrato.aLiberar)} já medidos que ainda não viraram título.</p>}
            {paginas(d.contratos, "contratos")}
          </Bloco>
        </div>

        <div className="grid items-start gap-4 @5xl:grid-cols-2">
          <Bloco titulo="Solicitações abertas" nota={filtrado ? "da obra inteira, em reais" : "em reais, sem centavos"}>
            {s.total === 0 ? <p className="py-6 text-sm text-muted-foreground">Nenhuma solicitação aberta.</p> : <TabelaDeSolicitacoes s={s} />}
            {s.semEstimativa > 0 && <p className="text-xs text-muted-foreground">{contar(s.semEstimativa, "item sem estimativa fica", "itens sem estimativa ficam")} fora do total.</p>}
            {paginas(s, "solicitacoes")}
          </Bloco>
          <Bloco titulo="Quanto disso entra no comprometido">
            <ContaDoComprometido conta={r.conta} falta="Falta entregar ou medir" comBarra />
            <p className="text-xs text-muted-foreground">O que já está no contas a pagar soma no comprometido por lá. Aqui entra só o resto, para a mesma compra não contar duas vezes.</p>
          </Bloco>
        </div>
      </div>
    </>
  );
}
