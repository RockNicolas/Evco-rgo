import type { ReactNode } from "react";
import { BarraDaTela } from "./barra-da-tela";

/** Título das telas de cadastro e consulta: a mesma faixa do alto usada nos painéis. */
export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return <BarraDaTela titulo={title} descricao={description} acoes={actions} />;
}
