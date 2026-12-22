"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import { useForm } from "react-hook-form";
import { FormDialog } from "@/components/form/form-dialog";
import { Button } from "@/components/ui/button";
import { criarEmpresaAction } from "../actions";
import { type EmpresaInput, empresaSchema } from "../schema";
import { EmpresaCampos } from "./empresa-campos";

export function EmpresaFormDialog() {
  const form = useForm<EmpresaInput>({
    resolver: zodResolver(empresaSchema),
    defaultValues: {
      nome: "",
      razaoSocial: "",
      cnpj: "",
      licencas: 5,
      ativo: true,
    },
  });

  return (
    <FormDialog
      form={form}
      title="Nova empresa"
      description="Cada empresa enxerga apenas as próprias obras."
      successMessage="Empresa criada."
      action={(values) => criarEmpresaAction(values)}
      onSuccess={() => form.reset()}
      trigger={
        <Button>
          <Plus />
          Nova empresa
        </Button>
      }
    >
      <EmpresaCampos form={form} idPrefix="empresa-nova" />
    </FormDialog>
  );
}
