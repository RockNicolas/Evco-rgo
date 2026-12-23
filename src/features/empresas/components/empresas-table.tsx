"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { useState } from "react";
import { DataTable } from "@/components/data-table";
import { Badge } from "@/components/ui/badge";
import type { UsuarioRow } from "@/features/auth/usuarios-admin";
import type { EmpresaOpcao, ObraOpcao } from "@/features/usuarios/components/usuario-form-dialog";
import { formatarCnpj } from "@/lib/cnpj";
import type { EmpresaRow } from "../service";
import { EmpresaDetalheDialog } from "./empresa-detalhe-dialog";

export function EmpresasTable({
  data,
  empresas,
  usuarios,
  obrasPorEmpresa,
  meuId,
}: {
  data: EmpresaRow[];
  empresas: EmpresaOpcao[];
  usuarios: UsuarioRow[];
  obrasPorEmpresa: Record<string, ObraOpcao[]>;
  meuId: string;
}) {
  const [abertaId, setAbertaId] = useState<string | null>(null);
  const aberta = data.find((e) => e.id === abertaId) ?? null;

  const columns: ColumnDef<EmpresaRow>[] = [
    { accessorKey: "nome", header: "Empresa", cell: ({ row }) => <span className="font-medium">{row.original.nome}</span> },
    {
      accessorKey: "url",
      header: "Endereço",
      cell: ({ row }) => (
        <a href={row.original.url} className="text-sm underline-offset-2 hover:underline" onClick={(e) => e.stopPropagation()}>
          {row.original.url.replace(/^https?:\/\//, "")}
        </a>
      ),
    },
    { accessorKey: "razaoSocial", header: "Razão social", cell: ({ row }) => row.original.razaoSocial ?? "—" },
    {
      accessorKey: "cnpj",
      header: "CNPJ",
      cell: ({ row }) => (row.original.cnpj ? formatarCnpj(row.original.cnpj) : "—"),
    },
    { accessorKey: "totalObras", header: "Obras" },
    {
      id: "usuarios",
      header: "Usuários",
      accessorFn: (e) => usuarios.filter((u) => !u.admin && u.vinculos.some((v) => v.empresaId === e.id)).length,
    },
    {
      id: "licencas",
      header: "Licenças",
      accessorFn: (e) => e.licencasUsadas,
      cell: ({ row }) => (
        <span className="tabular-nums">
          {row.original.licencasUsadas} de {row.original.licencas}
        </span>
      ),
    },
    {
      accessorKey: "ativo",
      header: "Situação",
      cell: ({ row }) =>
        row.original.ativo ? <Badge variant="secondary">Ativa</Badge> : <Badge variant="outline">Inativa</Badge>,
    },
  ];

  return (
    <>
      <DataTable
        columns={columns}
        data={data}
        searchPlaceholder="Buscar empresa..."
        emptyMessage="Nenhuma empresa cadastrada ainda."
        onRowClick={(empresa) => setAbertaId(empresa.id)}
        rowAriaLabel={(empresa) => `Abrir ${empresa.nome}`}
      />
      {aberta && (
        <EmpresaDetalheDialog
          key={aberta.id}
          empresa={aberta}
          empresas={empresas}
          usuarios={usuarios}
          obrasPorEmpresa={obrasPorEmpresa}
          meuId={meuId}
          open
          onOpenChange={(open) => {
            if (!open) setAbertaId(null);
          }}
        />
      )}
    </>
  );
}
