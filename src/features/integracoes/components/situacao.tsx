import { quandoFoi } from "@/features/resultado/lido";
import { ERP_LABEL, type IntegracaoStatus } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { AGENDAMENTOS } from "../config";
import { type emAndamento, leituraDaObra } from "../leitura";
import type { DetalheIntegracao } from "../service";
import { ConsultasDoDia } from "./consultas-do-dia";

type Andamento = ReturnType<typeof emAndamento>;

const PONTO: Record<IntegracaoStatus, string> = {
  ativa: "bg-emerald-600 ring-emerald-600/20",
  erro: "bg-alerta ring-alerta/20",
  pausada: "bg-muted-foreground/60 ring-muted-foreground/15",
};

function textos(d: DetalheIntegracao, admin: boolean, andamento: Andamento): { titulo: string; frase: string } {
  const erp = ERP_LABEL[d.erp];
  if (!d.sincronizavel) return { titulo: "Integração pausada", frase: `A sincronização com ${erp} ainda não está disponível: aguardando a documentação da API.` };
  if (d.status === "pausada") {
    return { titulo: "Integração pausada", frase: `Enquanto estiver pausada, nada é lido do ${erp}. ${admin ? "Teste a conexão para ativá-la." : "O administrador precisa testar a conexão."}` };
  }

  const agora =
    andamento === "executando"
      ? `Lendo o ${erp} agora: os números das obras podem mudar até terminar.`
      : andamento === "enfileirada"
        ? `Há uma sincronização na fila.${admin ? " Se ela não começar em alguns minutos, confira se o worker está rodando." : ""}`
        : null;
  if (d.status === "erro") return { titulo: "A última tentativa falhou", frase: [d.ultimoErro, agora].filter(Boolean).join(" ") };

  return { titulo: `Conectada ao ${erp}`, frase: agora ?? sobreAsObras(d, erp, admin) };
}

function sobreAsObras(d: DetalheIntegracao, erp: string, admin: boolean): string {
  const total = d.obras.length;
  if (total === 0) return `O ${erp} aceitou o acesso.${admin ? " Falta escolher as obras." : ""}`;
  const vinculadas = total === 1 ? "1 obra vinculada" : `${total} obras vinculadas`;
  const incompletas = d.obras.filter((o) => leituraDaObra(o, d.config).pendente).length;
  const todas = total > 1 ? "todas " : "";
  if (incompletas === 0) return `${vinculadas}, ${todas}com a leitura completa.`;
  return `${vinculadas}, ${incompletas < total ? `${incompletas} ` : todas}com a leitura incompleta. O que falta é buscado na próxima sincronização.`;
}

/** O alto da ficha: se o ERP está respondendo, de quando são os dados e quanto do limite do dia já foi usado. */
export function Situacao({ d, admin, andamento }: { d: DetalheIntegracao; admin: boolean; andamento: Andamento }) {
  const erp = ERP_LABEL[d.erp];
  const { titulo, frase } = textos(d, admin, andamento);
  const fatos = [
    { rotulo: "Última sincronização", valor: d.ultimaSyncEm ? quandoFoi(new Date(d.ultimaSyncEm)) : "nunca", classe: "first-letter:uppercase" },
    { rotulo: "Frequência", valor: AGENDAMENTOS.find((a) => a.value === d.agendamento)?.label ?? "Somente manual" },
    { rotulo: `Conta no ${erp}`, valor: d.endereco, classe: "break-all" },
  ];
  return (
    <section aria-labelledby="situacao" className="grid gap-5 rounded-2xl border border-linha bg-card p-4 text-card-foreground shadow-bloco">
      <div className="flex flex-wrap items-start justify-between gap-x-12 gap-y-4 rounded-xl bg-chao px-4 py-4">
        <div className="flex min-w-0 flex-1 basis-80 items-start gap-4">
          <span aria-hidden className={cn("mt-1.5 ml-1 size-3 shrink-0 rounded-full ring-4", PONTO[d.status], andamento === "executando" && "animate-pulse motion-reduce:animate-none")} />
          <div className="grid gap-0.5">
            <h2 id="situacao" className="text-lg leading-tight font-semibold">
              {titulo}
            </h2>
            <p className="max-w-[80ch] text-sm text-muted-foreground">{frase}</p>
          </div>
        </div>
        <dl className="flex flex-wrap gap-x-8 gap-y-3">
          {fatos.map(({ rotulo, valor, classe }) => (
            <div key={rotulo}>
              <dt className="text-xs text-muted-foreground">{rotulo}</dt>
              <dd className={cn("font-medium", classe)}>{valor}</dd>
            </div>
          ))}
        </dl>
      </div>
      {d.sincronizavel && <ConsultasDoDia cota={d.cotaHoje} erp={erp} admin={admin} />}
    </section>
  );
}
