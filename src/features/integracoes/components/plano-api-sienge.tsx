"use client";

import { useState } from "react";
import { type UseFormReturn, useWatch } from "react-hook-form";
import { Field } from "@/components/form/field";
import { SelectField } from "@/components/form/select-field";
import { Input } from "@/components/ui/input";
import { PLANOS_API_SIENGE, planoPelosLimites } from "../config";
import type { CriarIntegracaoInput } from "../schema";

/** Campo numérico que pode ficar vazio. */
const numeroOpcional = { setValueAs: (v: unknown) => (v === "" || v === null || v === undefined ? null : Number(v)) } as const;

const numeroBr = new Intl.NumberFormat("pt-BR");

/**
 * Escolha do pacote de API contratado no Sienge. O que se grava são os dois limites por dia; os
 * campos só aparecem em "outro", para quem tem um volume diferente dos pacotes publicados.
 */
export function PlanoApiSienge({ form }: { form: UseFormReturn<CriarIntegracaoInput> }) {
  const { register, control, setValue, formState } = form;
  const erros = formState.errors;
  const rest = useWatch({ control, name: "limiteRestDia" });
  const bulk = useWatch({ control, name: "limiteBulkDia" });
  const [digitando, setDigitando] = useState(false);
  const plano = digitando ? "outro" : planoPelosLimites(rest, bulk);
  const pacote = PLANOS_API_SIENGE.find((p) => p.value === plano);

  function escolher(valor: string) {
    setDigitando(valor === "outro");
    if (valor === "outro") return;
    const novo = PLANOS_API_SIENGE.find((p) => p.value === valor);
    setValue("limiteRestDia", novo?.rest ?? null, { shouldDirty: true, shouldValidate: true });
    setValue("limiteBulkDia", novo?.bulk ?? null, { shouldDirty: true, shouldValidate: true });
  }

  return (
    <>
      <Field
        label="Plano de API da empresa no Sienge"
        htmlFor="integ-plano"
        hint={
          pacote
            ? `Por dia: ${numeroBr.format(pacote.rest)} consultas REST (pedidos, contratos e medições) e ${numeroBr.format(pacote.bulk)} BULK (contas, orçamento e avanço). Ao chegar no limite, o EVCO para e continua na próxima sincronização.`
            : plano === "outro"
              ? "Informe os limites por dia do seu contrato. Em branco = sem limite."
              : "O pacote contratado no Sienge. Sem ele, o EVCO não controla quantas consultas faz por dia."
        }
      >
        <SelectField
          id="integ-plano"
          value={plano}
          onChange={escolher}
          options={[
            { value: "sem_limite", label: "Não sei (sem limite)" },
            ...PLANOS_API_SIENGE.map((p) => ({ value: p.value, label: p.label })),
            { value: "outro", label: "Outro: informar os limites" },
          ]}
        />
      </Field>
      {plano === "outro" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Limite de consultas REST por dia" htmlFor="integ-limite-rest" error={erros.limiteRestDia?.message}>
            <Input id="integ-limite-rest" type="number" inputMode="numeric" min={1} {...register("limiteRestDia", numeroOpcional)} />
          </Field>
          <Field label="Limite de consultas BULK por dia" htmlFor="integ-limite" error={erros.limiteBulkDia?.message}>
            <Input id="integ-limite" type="number" inputMode="numeric" min={1} {...register("limiteBulkDia", numeroOpcional)} />
          </Field>
        </div>
      )}
    </>
  );
}
