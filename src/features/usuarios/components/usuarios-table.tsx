"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { KeyRound, Pencil } from "lucide-react";
import { DataTable } from "@/components/data-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { UsuarioRow } from "@/features/auth/usuarios-admin";
import { formatDateTimeBR } from "@/lib/dates";
import { RedefinirSenhaDialog } from "./redefinir-senha-dialog";
import { type EmpresaOpcao, type ObraOpcao, UsuarioFormDialog } from "./usuario-form-dialog";

type Props = {
  data: UsuarioRow[];
  empresas: EmpresaOpcao[];
  obrasPorEmpresa: Record<string, ObraOpcao[]>;
  meuId: string;
  /** Dentro da empresa o nome dela já está no título; o perfil basta. */
  mostrarEmpresa?: boolean;
  /** Quando informado, editar e redefinir senha acontecem no mesmo modal. */
  onEditar?: (usuario: UsuarioRow) => void;
  onRedefinirSenha?: (usuario: UsuarioRow) => void;
};

export function UsuariosTable({
  data,
  empresas,
  obrasPorEmpresa,
  meuId,
  mostrarEmpresa = true,
  onEditar,
  onRedefinirSenha,
}: Props) {
  const columns: ColumnDef<UsuarioRow>[] = [
    { accessorKey: "nome", header: "Nome", cell: ({ row }) => <span className="font-medium">{row.original.nome}</span> },
    { accessorKey: "email", header: "E-mail" },
    {
      id: "perfil",
      header: "Perfil",
      accessorFn: (u) => (u.admin ? "Administrador" : u.vinculos.map((v) => v.papel).join(" ")),
      cell: ({ row }) =>
        row.original.admin ? (
          <Badge>Administrador</Badge>
        ) : (
          <div className="flex flex-wrap gap-1">
            {row.original.vinculos.map((v) => (
              <Badge key={v.empresaId} variant="secondary">
                {v.papel === "empresa" ? "Empresa" : "Cliente"}
                {mostrarEmpresa ? ` · ${v.empresaNome}` : ""}
              </Badge>
            ))}
          </div>
        ),
    },
    {
      accessorKey: "ativo",
      header: "Situação",
      cell: ({ row }) => (row.original.ativo ? <Badge variant="secondary">Ativo</Badge> : <Badge variant="outline">Desativado</Badge>),
    },
    {
      accessorKey: "criadoEm",
      header: "Criado em",
      cell: ({ row }) => formatDateTimeBR(new Date(row.original.criadoEm)),
    },
    {
      id: "acoes",
      header: () => <span className="sr-only">Ações</span>,
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex justify-end gap-1">
          {onEditar ? (
            <Button variant="ghost" size="icon-sm" aria-label={`Editar ${row.original.nome}`} onClick={() => onEditar(row.original)}>
              <Pencil />
            </Button>
          ) : (
            <UsuarioFormDialog usuario={row.original} empresas={empresas} obrasPorEmpresa={obrasPorEmpresa} meuId={meuId} />
          )}
          {onRedefinirSenha ? (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Redefinir senha de ${row.original.nome}`}
              onClick={() => onRedefinirSenha(row.original)}
            >
              <KeyRound />
            </Button>
          ) : (
            <RedefinirSenhaDialog usuarioId={row.original.id} nome={row.original.nome} />
          )}
        </div>
      ),
    },
  ];

  return (
    <DataTable
      columns={columns}
      data={data}
      searchPlaceholder="Buscar por nome ou e-mail..."
      emptyMessage="Nenhum usuário nesta lista."
    />
  );
}
