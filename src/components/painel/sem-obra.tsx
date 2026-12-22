import Link from "next/link";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

/** No lugar da tela, quando não há obra para mostrar. Não diz se a obra pedida existe para outra pessoa. */
export function SemObra({ admin, temObras, rota, perfil }: { admin: boolean; temObras: boolean; rota: string; perfil?: "admin" | "empresa" | "cliente" | "sem_acesso" }) {
  const link = "underline underline-offset-4";
  return (
    <Alert className="rounded-xl border-l-4 border-l-sidebar-primary bg-card shadow-bloco">
      <AlertTitle>{temObras ? "Obra não encontrada" : "Nenhuma obra para exibir"}</AlertTitle>
      <AlertDescription>
        {temObras ? (
          <p>
            Ela não existe ou não está liberada para você. Escolha outra no alto da tela ou <Link href={rota} className={link}>abra a sua primeira obra em andamento</Link>.
          </p>
        ) : admin ? (
          <p>
            Cadastre uma obra em <Link href="/obras" className={link}>Obras</Link> e importe ou sincronize os dados.
          </p>
        ) : perfil === "cliente" ? (
          <p>Este login é de cliente e ainda não tem obra liberada. Peça ao administrador para marcar as obras que você pode ver.</p>
        ) : (
          <p>Esta empresa ainda não tem obra cadastrada. Quando o administrador cadastrar ou sincronizar, elas aparecem aqui.</p>
        )}
      </AlertDescription>
    </Alert>
  );
}
