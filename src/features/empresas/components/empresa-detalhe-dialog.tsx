"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import type { UsuarioRow } from "@/features/auth/usuarios-admin";
import { RedefinirSenhaFormulario } from "@/features/usuarios/components/redefinir-senha-dialog";
import { UsuariosTable } from "@/features/usuarios/components/usuarios-table";
import { type EmpresaOpcao, type ObraOpcao, UsuarioFormulario } from "@/features/usuarios/components/usuario-form-dialog";
import type { ActionResult } from "@/lib/action-result";
import { formatarCnpj } from "@/lib/cnpj";
import { atualizarEmpresaAction } from "../actions";
import { type EmpresaInput, empresaSchema } from "../schema";
import type { EmpresaRow } from "../service";
import { EmpresaCampos } from "./empresa-campos";

type PainelUsuario =
  | { tipo: "lista" }
  | { tipo: "novo" }
  | { tipo: "editar"; usuario: UsuarioRow }
  | { tipo: "senha"; usuario: UsuarioRow };

function valoresDaEmpresa(empresa: EmpresaRow): EmpresaInput {
  return {
    nome: empresa.nome,
    razaoSocial: empresa.razaoSocial ?? "",
    cnpj: empresa.cnpj ? formatarCnpj(empresa.cnpj) : "",
    licencas: empresa.licencas,
    ativo: empresa.ativo,
  };
}

export function EmpresaDetalheDialog({
  empresa,
  empresas,
  usuarios,
  obrasPorEmpresa,
  meuId,
  open,
  onOpenChange,
}: {
  empresa: EmpresaRow;
  empresas: EmpresaOpcao[];
  usuarios: UsuarioRow[];
  obrasPorEmpresa: Record<string, ObraOpcao[]>;
  meuId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const daEmpresa = usuarios.filter((u) => !u.admin && u.vinculos.some((v) => v.empresaId === empresa.id));
  const obras = obrasPorEmpresa[empresa.id] ?? [];
  const opcao: EmpresaOpcao = {
    id: empresa.id,
    nome: empresa.nome,
    licencas: empresa.licencas,
    licencasUsadas: empresa.licencasUsadas,
  };
  const [painel, setPainel] = useState<PainelUsuario>({ tipo: "lista" });
  const [erro, setErro] = useState<string | null>(null);
  const form = useForm<EmpresaInput>({
    resolver: zodResolver(empresaSchema),
    defaultValues: valoresDaEmpresa(empresa),
  });

  const salvar = form.handleSubmit(async (values) => {
    setErro(null);
    let result: ActionResult<unknown>;
    try {
      result = await atualizarEmpresaAction(empresa.id, values);
    } catch {
      setErro("Não foi possível concluir a operação. Tente novamente.");
      return;
    }
    if (!result.ok) {
      setErro(result.error);
      for (const [campo, mensagem] of Object.entries(result.fieldErrors ?? {})) {
        form.setError(campo as keyof EmpresaInput, { message: mensagem });
      }
      return;
    }
    toast.success("Empresa atualizada.");
    router.refresh();
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setPainel({ tipo: "lista" });
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl lg:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{empresa.nome}</DialogTitle>
          <DialogDescription>
            {empresa.razaoSocial || "Sem razão social"}
            {empresa.cnpj ? ` · ${formatarCnpj(empresa.cnpj)}` : ""}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">{empresa.ativo ? "Ativa" : "Inativa"}</Badge>
          <Badge variant="outline">
            {empresa.licencasUsadas} de {empresa.licencas} licenças
          </Badge>
          <Badge variant="outline">{empresa.totalObras === 1 ? "1 obra" : `${empresa.totalObras} obras`}</Badge>
        </div>

        <section className="grid gap-1 rounded-lg border p-3">
          <h3 className="text-sm font-medium">Endereço e banco</h3>
          <p className="text-sm">
            <a href={empresa.url} className="font-medium underline-offset-2 hover:underline">
              {empresa.url}
            </a>
          </p>
          <p className="text-xs text-muted-foreground">
            Banco desta empresa no banco principal: {empresa.schemaNome ?? "ainda não criado"}. Os dados dela ficam separados das outras empresas.
          </p>
        </section>

        <section className="grid gap-4">
          <div className="grid gap-1">
            <h3 className="text-sm font-medium">Dados da empresa</h3>
            <p className="text-xs text-muted-foreground">Nome, documentos, licenças e situação.</p>
          </div>
          <form onSubmit={salvar} className="grid gap-4" noValidate>
            {erro && (
              <Alert variant="destructive">
                <AlertDescription>{erro}</AlertDescription>
              </Alert>
            )}
            <EmpresaCampos form={form} idPrefix="empresa-aberta" nomeLabel="Nome da empresa" />
            <div className="flex justify-end">
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting && <Loader2 className="animate-spin" />}
                Salvar dados
              </Button>
            </div>
          </form>
        </section>

        <Separator />

        <section className="grid gap-3">
          <div className="grid gap-1">
            <h3 className="text-sm font-medium">Obras</h3>
            <p className="text-xs text-muted-foreground">Obras desta empresa. O clique abre a ficha da obra.</p>
          </div>
          {obras.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhuma obra cadastrada nesta empresa.</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {obras.map((o) => (
                <li key={o.id}>
                  <Link
                    href={`/obras/${o.id}`}
                    className="inline-flex rounded-full border px-2.5 py-1 text-xs hover:bg-muted"
                  >
                    {o.codigo} — {o.nome}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <Separator />

        <section className="grid gap-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="grid gap-1">
              <h3 className="text-sm font-medium">Usuários</h3>
              <p className="text-xs text-muted-foreground">Quem entra por esta empresa, com perfil e licença.</p>
            </div>
            {painel.tipo === "lista" && empresa.ativo && (
              <Button type="button" onClick={() => setPainel({ tipo: "novo" })}>
                <Plus />
                Novo usuário
              </Button>
            )}
          </div>

          {painel.tipo === "novo" && (
            <UsuarioFormulario
              empresas={empresas}
              obrasPorEmpresa={obrasPorEmpresa}
              meuId={meuId}
              empresaFixa={opcao}
              onCancelar={() => setPainel({ tipo: "lista" })}
              onSucesso={() => setPainel({ tipo: "lista" })}
            />
          )}
          {painel.tipo === "editar" && (
            <UsuarioFormulario
              usuario={painel.usuario}
              empresas={empresas}
              obrasPorEmpresa={obrasPorEmpresa}
              meuId={meuId}
              empresaFixa={opcao}
              onCancelar={() => setPainel({ tipo: "lista" })}
              onSucesso={() => setPainel({ tipo: "lista" })}
            />
          )}
          {painel.tipo === "senha" && (
            <RedefinirSenhaFormulario
              usuarioId={painel.usuario.id}
              nome={painel.usuario.nome}
              onCancelar={() => setPainel({ tipo: "lista" })}
              onSucesso={() => setPainel({ tipo: "lista" })}
            />
          )}
          {painel.tipo === "lista" && (
            <UsuariosTable
              data={daEmpresa}
              empresas={empresas}
              obrasPorEmpresa={obrasPorEmpresa}
              meuId={meuId}
              mostrarEmpresa={false}
              onEditar={(usuario) => setPainel({ tipo: "editar", usuario })}
              onRedefinirSenha={(usuario) => setPainel({ tipo: "senha", usuario })}
            />
          )}
        </section>
      </DialogContent>
    </Dialog>
  );
}
