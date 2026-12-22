"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { KeyRound, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { Field } from "@/components/form/field";
import { FormDialog } from "@/components/form/form-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ActionResult } from "@/lib/action-result";
import { redefinirSenhaAction } from "../actions";
import { redefinirSenhaSchema } from "../schema";

type Values = z.infer<typeof redefinirSenhaSchema>;

export function RedefinirSenhaFormulario({
  usuarioId,
  nome,
  onCancelar,
  onSucesso,
}: {
  usuarioId: string;
  nome: string;
  onCancelar: () => void;
  onSucesso: () => void;
}) {
  const router = useRouter();
  const form = useForm<Values>({ resolver: zodResolver(redefinirSenhaSchema), defaultValues: { senha: "" } });
  const [erro, setErro] = useState<string | null>(null);

  const submit = form.handleSubmit(async (values) => {
    setErro(null);
    let result: ActionResult<unknown>;
    try {
      result = await redefinirSenhaAction(usuarioId, values);
    } catch {
      setErro("Não foi possível concluir a operação. Tente novamente.");
      return;
    }
    if (!result.ok) {
      setErro(result.error);
      if (result.fieldErrors?.senha) form.setError("senha", { message: result.fieldErrors.senha });
      return;
    }
    toast.success("Senha redefinida.");
    onSucesso();
    router.refresh();
  });

  return (
    <form onSubmit={submit} className="grid gap-4" noValidate>
      <div className="grid gap-1">
        <h3 className="text-sm font-medium">Redefinir senha</h3>
        <p className="text-xs text-muted-foreground">Define uma nova senha para {nome}. As sessões abertas dele serão encerradas.</p>
      </div>
      {erro && (
        <Alert variant="destructive">
          <AlertDescription>{erro}</AlertDescription>
        </Alert>
      )}
      <Field label="Nova senha" htmlFor={`senha-${usuarioId}`} error={form.formState.errors.senha?.message}>
        <Input id={`senha-${usuarioId}`} type="password" autoComplete="new-password" {...form.register("senha")} />
      </Field>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancelar}>
          Cancelar
        </Button>
        <Button type="submit" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting && <Loader2 className="animate-spin" />}
          Redefinir
        </Button>
      </div>
    </form>
  );
}

export function RedefinirSenhaDialog({ usuarioId, nome }: { usuarioId: string; nome: string }) {
  const form = useForm<Values>({ resolver: zodResolver(redefinirSenhaSchema), defaultValues: { senha: "" } });

  return (
    <FormDialog
      form={form}
      title="Redefinir senha"
      description={`Define uma nova senha para ${nome}. As sessões abertas dele serão encerradas.`}
      submitLabel="Redefinir"
      successMessage="Senha redefinida."
      action={(values) => redefinirSenhaAction(usuarioId, values)}
      onSuccess={() => form.reset()}
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label={`Redefinir senha de ${nome}`}>
          <KeyRound />
        </Button>
      }
    >
      <Field label="Nova senha" htmlFor={`senha-${usuarioId}`} error={form.formState.errors.senha?.message}>
        <Input id={`senha-${usuarioId}`} type="password" autoComplete="new-password" {...form.register("senha")} />
      </Field>
    </FormDialog>
  );
}
