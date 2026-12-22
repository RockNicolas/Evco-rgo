"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { UsuarioRow } from "@/features/auth/usuarios-admin";
import { RedefinirSenhaFormulario } from "@/features/usuarios/components/redefinir-senha-dialog";
import { UsuariosTable } from "@/features/usuarios/components/usuarios-table";
import { type EmpresaOpcao, type ObraOpcao, UsuarioFormulario } from "@/features/usuarios/components/usuario-form-dialog";

type PainelUsuario =
  | { tipo: "lista" }
  | { tipo: "novo" }
  | { tipo: "editar"; usuario: UsuarioRow }
  | { tipo: "senha"; usuario: UsuarioRow };

export function AdministradoresDialog({
  usuarios,
  empresas,
  obrasPorEmpresa,
  meuId,
}: {
  usuarios: UsuarioRow[];
  empresas: EmpresaOpcao[];
  obrasPorEmpresa: Record<string, ObraOpcao[]>;
  meuId: string;
}) {
  const [open, setOpen] = useState(false);
  const [painel, setPainel] = useState<PainelUsuario>({ tipo: "lista" });
  const lista = usuarios.filter((u) => u.admin || u.vinculos.length === 0);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setPainel({ tipo: "lista" });
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline">Administradores</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl lg:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Administradores</DialogTitle>
          <DialogDescription>
            Administradores veem todas as empresas. Quem está sem vínculo também aparece aqui, até ser ligado a uma empresa.
          </DialogDescription>
        </DialogHeader>
        {painel.tipo === "lista" && (
          <div className="flex justify-end">
            <Button type="button" onClick={() => setPainel({ tipo: "novo" })}>
              <Plus />
              Novo usuário
            </Button>
          </div>
        )}
        {painel.tipo === "novo" && (
          <UsuarioFormulario
            empresas={empresas}
            obrasPorEmpresa={obrasPorEmpresa}
            meuId={meuId}
            criarComoAdmin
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
            data={lista}
            empresas={empresas}
            obrasPorEmpresa={obrasPorEmpresa}
            meuId={meuId}
            onEditar={(usuario) => setPainel({ tipo: "editar", usuario })}
            onRedefinirSenha={(usuario) => setPainel({ tipo: "senha", usuario })}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
