"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useId } from "react";
import { type UseFormReturn, useForm } from "react-hook-form";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Field } from "@/components/form/field";
import { FormDialog } from "@/components/form/form-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { mesPorExtenso } from "@/features/dashboards/periodo";
import { comParams } from "@/lib/url";
import { comentarMesAction, fecharMesAction, reabrirMesAction } from "../actions";
import { mesPerto } from "../meses";
import { type ComentarioInput, comentarioSchema } from "../schema";

type Props = { obra: string; mes: string };

function CampoComentario({ form, rotulo }: { form: UseFormReturn<ComentarioInput>; rotulo: string }) {
  const id = useId();
  const erro = form.formState.errors.comentario?.message;
  return (
    <Field label={rotulo} htmlFor={id} error={erro}>
      <Textarea id={id} rows={5} className="min-h-28" placeholder="O que explica o mês: avanço, atrasos, compras grandes." aria-invalid={!!erro} {...form.register("comentario")} />
    </Field>
  );
}

const useComentario = (comentario: string) => useForm<ComentarioInput>({ resolver: zodResolver(comentarioSchema), values: { comentario } });

/** Guarda os números do mês. Os avisos são o que ainda vale conferir: não impedem de fechar. `aberto` = o mês que está na tela. */
export function FecharMes({ obra, mes, aberto, avisos, rota }: Props & { aberto: string; avisos: string[]; rota: string }) {
  const router = useRouter();
  const form = useComentario("");
  const nome = mesPorExtenso(mes);
  return (
    <FormDialog
      form={form}
      title={`Fechar ${nome}`}
      description="O EVCO guarda os números deste mês como estão agora. O que mudar depois entra no mês seguinte."
      submitLabel="Fechar mês"
      successMessage={`RGO de ${nome} fechado.`}
      action={({ comentario }) => fecharMesAction({ obraId: obra, mes, comentario })}
      onSuccess={() => router.push(comParams(rota, { obra, mes }), { scroll: false })}
      trigger={
        <Button className="h-auto min-h-8 w-full whitespace-normal">
          Fechar {mesPerto(mes, aberto)}
        </Button>
      }
    >
      {avisos.length > 0 && (
        <Alert>
          <AlertTitle>Antes de fechar</AlertTitle>
          <AlertDescription>
            <ul className="grid list-disc gap-1 pl-4">
              {avisos.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}
      <CampoComentario form={form} rotulo="Comentário da obra (opcional)" />
    </FormDialog>
  );
}

export function EditarComentario({ obra, mes, comentario }: Props & { comentario: string | null }) {
  const form = useComentario(comentario ?? "");
  return (
    <FormDialog
      form={form}
      title={`Comentário de ${mesPorExtenso(mes)}`}
      description="Só o texto muda. Os números do mês fechado continuam os mesmos."
      successMessage="Comentário salvo."
      action={(d) => comentarMesAction({ obraId: obra, mes, comentario: d.comentario })}
      trigger={
        <Button variant="outline" size="sm">
          {comentario ? "Editar comentário" : "Escrever comentário"}
        </Button>
      }
    >
      <CampoComentario form={form} rotulo="Comentário da obra" />
    </FormDialog>
  );
}

export function ReabrirMes({ obra, mes }: Props) {
  const nome = mesPorExtenso(mes);
  return (
    <ConfirmDialog
      title={`Reabrir ${nome}?`}
      description="Os números guardados e o comentário saem da tela, e o mês volta a mudar até ser fechado de novo. O que estava fechado continua registrado na Auditoria."
      confirmLabel="Reabrir mês"
      successMessage={`RGO de ${nome} reaberto.`}
      action={() => reabrirMesAction({ obraId: obra, mes })}
      trigger={
        <Button variant="outline" size="sm">
          Reabrir mês
        </Button>
      }
    />
  );
}
