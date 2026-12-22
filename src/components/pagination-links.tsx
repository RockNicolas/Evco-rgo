import Link from "next/link";
import { Button } from "@/components/ui/button";
import { type Params, comParams } from "@/lib/url";

/** Paginação por links (servidor), preservando os demais parâmetros da URL. `param` = nome dela na URL, quando há mais de uma na tela. */
export function PaginationLinks({
  basePath,
  params,
  pagina,
  totalPaginas,
  total,
  param = "pagina",
}: {
  basePath: string;
  params: Params;
  pagina: number;
  totalPaginas: number;
  total: number;
  param?: string;
}) {
  const href = (p: number) => comParams(basePath, { ...params, [param]: p > 1 ? p : undefined });

  return (
    <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
      <span>
        {total} registro(s) · página {pagina} de {totalPaginas}
      </span>
      <div className="flex gap-2">
        {pagina > 1 ? (
          <Button asChild variant="outline" size="sm">
            <Link href={href(pagina - 1)}>Anterior</Link>
          </Button>
        ) : (
          <Button variant="outline" size="sm" disabled>
            Anterior
          </Button>
        )}
        {pagina < totalPaginas ? (
          <Button asChild variant="outline" size="sm">
            <Link href={href(pagina + 1)}>Próxima</Link>
          </Button>
        ) : (
          <Button variant="outline" size="sm" disabled>
            Próxima
          </Button>
        )}
      </div>
    </div>
  );
}
