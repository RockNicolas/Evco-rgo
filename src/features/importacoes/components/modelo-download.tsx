import { Download, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DATASETS, MODELO } from "../modelo";

/** Modelo vazio da planilha: qualquer perfil que consulta Importações pode baixar. */
export function ModeloDownload({ envioPeloAdmin }: { envioPeloAdmin: boolean }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileSpreadsheet className="size-5" />
          Modelo padrão
        </CardTitle>
        <CardDescription>
          {envioPeloAdmin
            ? "Preencha o modelo e envie o arquivo abaixo. O sistema mostra uma prévia e os erros por linha antes de gravar qualquer coisa."
            : "Baixe o modelo para preparar lançamentos, orçamento e avanço físico. O envio e a confirmação ficam com o administrador."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-2 text-sm">
        <Button asChild variant="outline" size="sm">
          <a href="/api/importacoes/modelo?formato=xlsx" download>
            <Download />
            Baixar modelo (.xlsx)
          </a>
        </Button>
        <span className="text-muted-foreground">ou modelo .csv de:</span>
        {DATASETS.map((d) => (
          <Button key={d} asChild variant="ghost" size="sm">
            <a href={`/api/importacoes/modelo?formato=csv&dataset=${d}`} download>
              {MODELO[d].titulo.split(" (")[0]}
            </a>
          </Button>
        ))}
      </CardContent>
    </Card>
  );
}
