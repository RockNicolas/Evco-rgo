import { Skeleton } from "@/components/ui/skeleton";

/** Esqueleto do miolo da tela, enquanto a rota ou o filtro ainda não chegou. */
export function EsqueletoDaTela() {
  return (
    <div className="grid gap-4" aria-busy="true" aria-live="polite">
      <p className="sr-only">Carregando</p>
      <Skeleton className="h-8 w-52" />
      <Skeleton className="h-4 w-full max-w-xl" />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Skeleton className="h-56" />
        <Skeleton className="h-56" />
      </div>
      <Skeleton className="h-64" />
    </div>
  );
}
