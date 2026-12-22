import Link from "next/link";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

/** No lugar da tela, quando não há obra para mostrar. Não diz se a obra pedida existe para outra pessoa. */
export function SemObra({ admin, temObras, rota }: { admin: boolean; temObras: boolean; rota: string }) {
  const link = "underline underline-offset-4";
  return (
    <Alert className="bg-card">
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
        ) : (
          <p>Quando houver obras liberadas para você, elas aparecem aqui.</p>
        )}
      </AlertDescription>
    </Alert>
  );
}
