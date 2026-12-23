"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { FormDialog } from "@/components/form/form-dialog";
import { Button } from "@/components/ui/button";
import { slugify } from "@/lib/slug";
import { urlDaEmpresa } from "@/lib/dominio";
import { criarEmpresaAction } from "../actions";
import { type EmpresaInput, empresaSchema } from "../schema";
import { EmpresaCampos } from "./empresa-campos";

export function EmpresaFormDialog({ urlBase }: { urlBase: string }) {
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
  const slug = slugify(useWatch({ control: form.control, name: "nome" }) ?? "");
  const previa = slug ? urlDaEmpresa(slug, urlBase) : null;

  return (
    <FormDialog
      form={form}
      title="Nova empresa"
      description="Cada empresa ganha o próprio endereço no domínio e o próprio banco dentro do banco principal."
      successMessage="Empresa criada."
      action={(values) => criarEmpresaAction(values)}
      onSuccess={(data) => {
        form.reset();
        const url = data && typeof data === "object" && "url" in data && typeof data.url === "string" ? data.url : null;
        if (url) toast.message(`Endereço da empresa: ${url}`);
      }}
      trigger={
        <Button>
          <Plus />
          Nova empresa
        </Button>
      }
    >
      <EmpresaCampos form={form} idPrefix="empresa-nova" />
      {previa && (
        <p className="text-sm text-muted-foreground">
          Endereço: <span className="font-medium text-foreground">{previa}</span>
        </p>
      )}
    </FormDialog>
  );
}
