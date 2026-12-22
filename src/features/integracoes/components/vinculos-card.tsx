"use client";

import { Loader2, RefreshCw, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { SelectField } from "@/components/form/select-field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { contratarObrasDoErpAction, criarObrasDoErpAction, listarObrasDoErpAction, salvarVinculosAction } from "../actions";
import type { ObraDoErp, VinculoRow } from "../service";

const NENHUMA = "nenhuma";

export type ObraRgo = { id: string; codigo: string; nome: string };

/** Quais obras do ERP o cliente contratou. Sem vínculo, a obra do ERP é ignorada na sincronização. */
export function VinculosCard({
  integracaoId,
  vinculos,
  obrasRgo,
  podeBuscar,
  obrasIniciais = null,
  erroInicial = null,
}: {
  integracaoId: string;
  vinculos: VinculoRow[];
  obrasRgo: ObraRgo[];
  /** Integração ativa e ERP com leitura: dá para puxar a lista de obras. */
  podeBuscar: boolean;
  obrasIniciais?: ObraDoErp[] | null;
  erroInicial?: string | null;
}) {
  const router = useRouter();
  const [obrasErp, setObrasErp] = useState<ObraDoErp[] | null>(obrasIniciais);
  const [marcadas, setMarcadas] = useState<Record<string, boolean>>(() =>
    Object.fromEntries((obrasIniciais ?? []).map((o) => [o.idOrigem, !!o.vinculadaA])),
  );
  const [escolhas, setEscolhas] = useState<Record<string, string>>(() =>
    Object.fromEntries((obrasIniciais ?? []).filter((o) => o.vinculadaA).map((o) => [o.idOrigem, o.vinculadaA as string])),
  );
  const [ocupado, setOcupado] = useState<"carregar" | "salvar" | "criar" | "mapear" | null>(null);
  const [erro, setErro] = useState<string | null>(erroInicial);
  const [avancado, setAvancado] = useState(false);

  async function carregar() {
    setOcupado("carregar");
    setErro(null);
    try {
      const r = await listarObrasDoErpAction(integracaoId);
      if (!r.ok) {
        setErro(r.error);
        return;
      }
      setObrasErp(r.data);
      setMarcadas(Object.fromEntries(r.data.map((o) => [o.idOrigem, !!o.vinculadaA])));
      setEscolhas(Object.fromEntries(r.data.filter((o) => o.vinculadaA).map((o) => [o.idOrigem, o.vinculadaA as string])));
    } catch {
      setErro("Não foi possível consultar o ERP. Tente novamente.");
    } finally {
      setOcupado(null);
    }
  }

  async function salvarContratadas() {
    if (!obrasErp) return;
    setOcupado("salvar");
    setErro(null);
    try {
      const obras = obrasErp.filter((o) => marcadas[o.idOrigem]).map((o) => ({ idOrigem: o.idOrigem, nome: o.nome }));
      const r = await contratarObrasDoErpAction({ integracaoId, obras });
      if (!r.ok) {
        setErro(r.error);
        return;
      }
      toast.success(
        r.data.vinculadas === 0
          ? "Nenhuma obra contratada. A sincronização fica sem obras."
          : `${r.data.vinculadas} obra(s) contratada(s)${r.data.criadas > 0 ? `, ${r.data.criadas} criada(s) no EVCO` : ""}.`,
      );
      router.refresh();
      await carregar();
    } catch {
      setErro("Não foi possível salvar as obras contratadas. Tente novamente.");
    } finally {
      setOcupado(null);
    }
  }

  async function salvarMapeamento() {
    setOcupado("mapear");
    setErro(null);
    try {
      const lista = Object.entries(escolhas)
        .filter(([, obraId]) => obraId && obraId !== NENHUMA)
        .map(([idOrigem, obraId]) => ({ idOrigem, obraId }));
      const r = await salvarVinculosAction({ integracaoId, vinculos: lista });
      if (!r.ok) {
        setErro(r.error);
        return;
      }
      toast.success("Vínculos salvos.");
      router.refresh();
      await carregar();
    } catch {
      setErro("Não foi possível salvar os vínculos. Tente novamente.");
    } finally {
      setOcupado(null);
    }
  }

  async function criarFaltantes() {
    if (!obrasErp) return;
    const faltantes = obrasErp.filter((o) => !escolhas[o.idOrigem] || escolhas[o.idOrigem] === NENHUMA).map((o) => ({ idOrigem: o.idOrigem, nome: o.nome }));
    if (faltantes.length === 0) return;
    setOcupado("criar");
    setErro(null);
    try {
      const r = await criarObrasDoErpAction({ integracaoId, obras: faltantes });
      if (!r.ok) {
        setErro(r.error);
        return;
      }
      toast.success(`${r.data.criadas} obra(s) criada(s) e vinculada(s).`);
      router.refresh();
      await carregar();
    } catch {
      setErro("Não foi possível criar as obras. Tente novamente.");
    } finally {
      setOcupado(null);
    }
  }

  const semVinculo = obrasErp?.filter((o) => !escolhas[o.idOrigem] || escolhas[o.idOrigem] === NENHUMA).length ?? 0;
  const qtdMarcadas = obrasErp?.filter((o) => marcadas[o.idOrigem]).length ?? 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Obras contratadas</CardTitle>
        <CardDescription>
          Depois de informar os dados do Sienge e testar a conexão, o EVCO puxa as obras do ERP. Marque só as que este cliente contratou.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {erro && (
          <Alert variant="destructive">
            <AlertDescription>{erro}</AlertDescription>
          </Alert>
        )}

        {!podeBuscar ? (
          <p className="text-sm text-muted-foreground">Teste a conexão para puxar as obras do ERP e escolher as contratadas.</p>
        ) : obrasErp === null ? (
          <>
            {vinculos.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhuma obra vinculada ainda.</p>
            ) : (
              <ul className="grid gap-1 text-sm" aria-label="Vínculos atuais">
                {vinculos.map((v) => (
                  <li key={v.idOrigem} className="flex flex-wrap gap-x-2">
                    <span className="text-muted-foreground">ERP {v.idOrigem}</span>
                    <span aria-hidden>→</span>
                    <span className="font-medium">
                      {v.obraCodigo} — {v.obraNome}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <div>
              <Button variant="outline" onClick={carregar} disabled={ocupado !== null}>
                {ocupado === "carregar" ? <Loader2 className="animate-spin" /> : <RefreshCw />}
                Buscar obras no Sienge
              </Button>
            </div>
          </>
        ) : (
          <>
            {obrasErp.length === 0 ? (
              <p className="text-sm text-muted-foreground">O ERP não retornou nenhuma obra para estas credenciais.</p>
            ) : (
              <div className="grid max-h-[min(28rem,60svh)] gap-2 overflow-y-auto rounded-md border p-2">
                {obrasErp.map((o) => (
                  <label key={o.idOrigem} className="flex items-start gap-3 rounded-md px-2 py-2 hover:bg-muted/60">
                    <Checkbox
                      checked={!!marcadas[o.idOrigem]}
                      onCheckedChange={(marcado) => setMarcadas((atual) => ({ ...atual, [o.idOrigem]: marcado === true }))}
                      aria-label={o.nome}
                      className="mt-0.5"
                    />
                    <span className="grid">
                      <span className="font-medium">{o.nome}</span>
                      <span className="text-xs text-muted-foreground">
                        ERP {o.idOrigem}
                        {o.tipo ? ` · ${o.tipo}` : ""}
                        {o.vinculadaA ? " · já no EVCO" : ""}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Button onClick={salvarContratadas} disabled={ocupado !== null}>
                {ocupado === "salvar" ? <Loader2 className="animate-spin" /> : <Save />}
                Salvar obras contratadas
              </Button>
              <Button variant="outline" onClick={carregar} disabled={ocupado !== null}>
                {ocupado === "carregar" ? <Loader2 className="animate-spin" /> : <RefreshCw />}
                Buscar obras no Sienge
              </Button>
              <span className="self-center text-sm text-muted-foreground">{qtdMarcadas} selecionada(s)</span>
            </div>

            <details className="rounded-lg border p-3" open={avancado} onToggle={(e) => setAvancado(e.currentTarget.open)}>
              <summary className="cursor-pointer text-sm font-medium">Vincular cadastros do ERP a obras já existentes</summary>
              <p className="mt-2 text-sm text-muted-foreground">
                Use isto quando uma obra do EVCO junta mais de um cadastro do ERP (a obra e os centros de custo dela). Os valores se somam.
              </p>
              {obrasErp.length > 0 && (
                <div className="mt-3 grid gap-3">
                  {obrasErp.map((o) => (
                    <div key={o.idOrigem} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_1fr] sm:items-center">
                      <div className="grid">
                        <span className="font-medium">{o.nome}</span>
                        <span className="text-xs text-muted-foreground">
                          ERP {o.idOrigem}
                          {o.tipo ? ` · ${o.tipo}` : ""}
                        </span>
                      </div>
                      <SelectField
                        id={`vinculo-${o.idOrigem}`}
                        value={escolhas[o.idOrigem] ?? NENHUMA}
                        onChange={(v) => setEscolhas((atual) => ({ ...atual, [o.idOrigem]: v }))}
                        options={[
                          { value: NENHUMA, label: "— Não vincular —" },
                          ...obrasRgo.map((r) => ({ value: r.id, label: `${r.codigo} — ${r.nome}` })),
                        ]}
                      />
                    </div>
                  ))}
                  <div className="flex flex-wrap gap-2">
                    <Button onClick={salvarMapeamento} disabled={ocupado !== null} variant="outline">
                      {ocupado === "mapear" ? <Loader2 className="animate-spin" /> : <Save />}
                      Salvar vínculos
                    </Button>
                    {semVinculo > 0 && (
                      <Button variant="outline" onClick={criarFaltantes} disabled={ocupado !== null}>
                        {ocupado === "criar" && <Loader2 className="animate-spin" />}
                        Criar {semVinculo} obra(s) no EVCO
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </details>
          </>
        )}
      </CardContent>
    </Card>
  );
}
