"use client";

import { Controller, type UseFormReturn } from "react-hook-form";
import { Field } from "@/components/form/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { EmpresaInput } from "../schema";

export function EmpresaCampos({
  form,
  idPrefix,
  nomeLabel = "Nome",
}: {
  form: UseFormReturn<EmpresaInput>;
  idPrefix: string;
  nomeLabel?: string;
}) {
  const { register, control, formState } = form;

  return (
    <>
      <Field label={nomeLabel} htmlFor={`${idPrefix}-nome`} error={formState.errors.nome?.message}>
        <Input id={`${idPrefix}-nome`} autoComplete="off" aria-invalid={!!formState.errors.nome} {...register("nome")} />
      </Field>
      <Field label="Razão social" htmlFor={`${idPrefix}-razao`} error={formState.errors.razaoSocial?.message}>
        <Input id={`${idPrefix}-razao`} autoComplete="off" {...register("razaoSocial")} />
      </Field>
      <Field
        label="CNPJ"
        htmlFor={`${idPrefix}-cnpj`}
        error={formState.errors.cnpj?.message}
        hint="Opcional. Aceita o formato numérico e o alfanumérico."
      >
        <Input id={`${idPrefix}-cnpj`} autoComplete="off" placeholder="00.000.000/0000-00" {...register("cnpj")} />
      </Field>
      <Field
        label="Total de licenças de uso"
        htmlFor={`${idPrefix}-licencas`}
        error={formState.errors.licencas?.message}
        hint="Quantos usuários esta empresa poderá ter (perfil Empresa e Cliente). O administrador do EVCO não entra nessa conta."
      >
        <Input
          id={`${idPrefix}-licencas`}
          type="number"
          inputMode="numeric"
          min={1}
          max={9999}
          {...register("licencas", { valueAsNumber: true })}
        />
      </Field>
      <Controller
        control={control}
        name="ativo"
        render={({ field }) => (
          <div className="flex items-center justify-between rounded-lg border p-3">
            <div className="grid gap-0.5">
              <span className="text-sm font-medium">Empresa ativa</span>
              <span className="text-xs text-muted-foreground">
                Inativa: os usuários vinculados perdem o acesso até a reativação.
              </span>
            </div>
            <Switch checked={field.value} onCheckedChange={field.onChange} aria-label="Empresa ativa" />
          </div>
        )}
      />
    </>
  );
}
