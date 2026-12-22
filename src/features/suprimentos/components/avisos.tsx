import Link from "next/link";
import type { ReactNode } from "react";
import { formatBRL } from "@/lib/money";
import { comParams } from "@/lib/url";
import type { DadosDeSuprimentos } from "../queries";

const LINK = "font-medium text-foreground underline underline-offset-4";

const Aviso = ({ titulo, children }: { titulo: string; children: ReactNode }) => (
  <li className="flex gap-2.5 border-b border-linha px-4 py-3 last:border-b-0">
    <span aria-hidden className="mt-1 size-3 shrink-0 bg-alerta" />
    <div className="max-w-4xl text-sm">
      <h2 className="font-sans font-semibold">{titulo}</h2>
      <p className="text-muted-foreground">{children}</p>
    </div>
  </li>
);

const lista = new Intl.ListFormat("pt-BR", { type: "conjunction" });
const nomes = (f: string[]) => lista.format(f.length > 3 ? [...f.slice(0, 2), `mais ${f.length - 2} fornecedores`] : f);

/** O que o ERP não deixa claro: em vez de somar e errar para mais, a tela diz o que ficou de fora e como resolver. */
export function Avisos({ d, admin }: { d: DadosDeSuprimentos; admin: boolean }) {
  const { duvida } = d.resumo.conta;
  const { semSaldo, emDuvida } = d.resumo;
  if (duvida === 0 && semSaldo === 0) return null;
  return (
    <ul aria-label="A conferir" className="rounded-2xl border border-linha bg-card shadow-bloco">
      {duvida > 0 && (
        <Aviso titulo={`${formatBRL(duvida)} podem já estar no contas a pagar`}>
          Há previsões de {nomes(emDuvida)} que o Sienge não liga a nenhum pedido ou contrato. Para não contar a mesma compra duas vezes, esse valor não foi somado de novo.{" "}
          <Link href={comParams("/contas-a-pagar", { obra: d.obra.id, tipo: "previsao", prazo: "todas", q: emDuvida.length === 1 ? emDuvida[0] : undefined })} className={LINK}>
            Ver as previsões
          </Link>
          .{" "}
          {admin ? (
            <>
              Se forem outras compras, mude a regra na edição da integração, em{" "}
              <Link href="/integracoes" className={LINK}>
                Integrações
              </Link>
              .
            </>
          ) : (
            "Se forem outras compras, avise o administrador."
          )}
        </Aviso>
      )}
      {semSaldo > 0 && (
        <Aviso titulo={semSaldo === 1 ? "1 pedido ou contrato sem o saldo" : `${semSaldo} pedidos ou contratos sem o saldo`}>
          O Sienge ainda não informou quanto falta entregar ou medir. {semSaldo === 1 ? "Ele aparece na lista, mas não soma" : "Eles aparecem nas listas, mas não somam"} no comprometido.
        </Aviso>
      )}
    </ul>
  );
}
