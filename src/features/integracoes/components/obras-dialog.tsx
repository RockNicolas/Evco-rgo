"use client";

import { Loader2, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, Suspense, use, useState } from "react";
import { toast } from "sonner";
import { SelectField } from "@/components/form/select-field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { ActionResult } from "@/lib/action-result";
import { buscaPorPalavras } from "@/lib/busca";
import { contratarObrasDoErpAction, criarObrasDoErpAction, listarObrasDoErpAction, salvarVinculosAction } from "../actions";
import type { ObraDoErp } from "../service";

const NENHUMA = "nenhuma";

export type ObraRgo = { id: string; codigo: string; nome: string };
type Lista = Promise<ActionResult<ObraDoErp[]>>;
type Props = { integracaoId: string; erp: string; obrasRgo: ObraRgo[] };

/** Quais obras do ERP entram no EVCO. A lista só é pedida ao ERP quando a janela abre: a tela em si não o consulta. */
export function ObrasDialog({ trigger, ...props }: Props & { trigger: ReactNode }) {
  const [aberta, setAberta] = useState(false);
  const [lista, setLista] = useState<Lista | null>(null);
  const buscar = () => setLista(listarObrasDoErpAction(props.integracaoId).catch(() => ({ ok: false as const, error: "Não foi possível consultar o ERP. Tente novamente." })));

  return (
    <Dialog
      open={aberta}
      onOpenChange={(abrir) => {
        setAberta(abrir);
        if (abrir) buscar();
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      {/* Só o miolo rola: com muitas obras, o botão de salvar continua à vista. */}
      <DialogContent className="flex max-h-[90svh] flex-col sm:max-w-xl lg:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Escolher obras do {props.erp}</DialogTitle>
          <DialogDescription>Marque as obras que esta empresa contratou. Só elas são lidas do {props.erp}.</DialogDescription>
        </DialogHeader>
        {lista && (
          <Suspense
            fallback={
              <p role="status" className="flex items-center justify-center gap-2 py-12 text-muted-foreground">
                <Loader2 aria-hidden className="size-4 animate-spin" />
                Buscando as obras no {props.erp}...
              </p>
            }
          >
            <Resposta lista={lista} buscarDeNovo={buscar} fechar={() => setAberta(false)} {...props} />
          </Suspense>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Resposta({ lista, buscarDeNovo, ...props }: Props & { lista: Lista; buscarDeNovo: () => void; fechar: () => void }) {
  const r = use(lista);
  if (r.ok) return <Escolha obras={r.data} {...props} />;
  return (
    <>
      <Alert variant="destructive">
        <AlertDescription>{r.error}</AlertDescription>
      </Alert>
      <Button variant="outline" className="self-start" onClick={buscarDeNovo}>
        Buscar de novo
      </Button>
    </>
  );
}

function Escolha({ obras, erp, integracaoId, obrasRgo, fechar }: Props & { obras: ObraDoErp[]; fechar: () => void }) {
  const router = useRouter();
  const [marcadas, setMarcadas] = useState<ReadonlySet<string>>(() => new Set(obras.filter((o) => o.vinculadaA).map((o) => o.idOrigem)));
  const [escolhas, setEscolhas] = useState<Record<string, string>>(() => Object.fromEntries(obras.map((o) => [o.idOrigem, o.vinculadaA ?? NENHUMA])));
  const [gravando, setGravando] = useState<"contratar" | "mapear" | "criar" | null>(null);
  const [busca, setBusca] = useState("");

  async function gravar<T>(qual: NonNullable<typeof gravando>, acao: Promise<ActionResult<T>>, aviso: (dados: T) => string) {
    setGravando(qual);
    try {
      const r = await acao;
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(aviso(r.data));
      fechar();
      router.refresh();
    } catch {
      toast.error("Não foi possível salvar as obras. Tente novamente.");
    } finally {
      setGravando(null);
    }
  }

  const doErp = (lista: ObraDoErp[]) => lista.map((o) => ({ idOrigem: o.idOrigem, nome: o.nome }));
  const contratar = () =>
    gravar("contratar", contratarObrasDoErpAction({ integracaoId, obras: doErp(obras.filter((o) => marcadas.has(o.idOrigem))) }), ({ vinculadas, criadas }) =>
      vinculadas === 0
        ? "Nenhuma obra contratada. A sincronização fica sem obras."
        : `${vinculadas === 1 ? "1 obra contratada" : `${vinculadas} obras contratadas`}${criadas > 0 ? `, ${criadas === 1 ? "1 criada" : `${criadas} criadas`} no EVCO` : ""}.`,
    );
  const mapear = () =>
    gravar(
      "mapear",
      salvarVinculosAction({ integracaoId, vinculos: Object.entries(escolhas).flatMap(([idOrigem, obraId]) => (obraId === NENHUMA ? [] : [{ idOrigem, obraId }])) }),
      () => "Vínculos salvos.",
    );
  const semVinculo = obras.filter((o) => escolhas[o.idOrigem] === NENHUMA);
  const criar = () => gravar("criar", criarObrasDoErpAction({ integracaoId, obras: doErp(semVinculo) }), ({ criadas }) => (criadas === 1 ? "1 obra criada e vinculada." : `${criadas} obras criadas e vinculadas.`));

  if (obras.length === 0) return <p className="py-6 text-muted-foreground">O {erp} não devolveu nenhuma obra para estas credenciais.</p>;

  const casa = buscaPorPalavras(busca);
  const encontradas = obras.filter((o) => casa(`${o.nome} erp ${o.idOrigem}`));
  const deixamDeVir = obras.filter((o) => o.vinculadaA && !marcadas.has(o.idOrigem)).length;

  return (
    <>
      <div className="-mx-4 min-h-0 space-y-4 overflow-y-auto px-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5">
          <div className="relative min-w-0 flex-1 basis-60">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome ou número do ERP" aria-label="Buscar obra" className="pl-8" />
          </div>
          <span className="text-muted-foreground" aria-live="polite">
              {busca.trim() ? `${encontradas.length} de ${obras.length} obras` : `${obras.length} obras`}
          </span>
        </div>

        <div className="grid max-h-[max(14rem,45svh)] content-start gap-1 overflow-y-auto rounded-xl border border-linha p-1.5">
          {encontradas.length === 0 && <p className="p-2 text-muted-foreground">Nenhuma obra com esse nome ou número.</p>}
          {encontradas.map((o) => (
            <label key={o.idOrigem} className="flex cursor-pointer items-start gap-3 rounded-lg p-2 hover:bg-accent/60 has-data-[state=checked]:bg-accent">
              <Checkbox
                checked={marcadas.has(o.idOrigem)}
                onCheckedChange={(marcar) =>
                  setMarcadas((antes) => {
                    const depois = new Set(antes);
                    if (marcar === true) depois.add(o.idOrigem);
                    else depois.delete(o.idOrigem);
                    return depois;
                  })
                }
                aria-label={o.nome}
                className="mt-0.5"
              />
              <span className="grid">
                <span className="font-medium">{o.nome}</span>
                <span className="text-xs text-muted-foreground">
                  Número {o.idOrigem}
                  {o.tipo && `, ${o.tipo}`}
                  {o.vinculadaA && ", já no EVCO"}
                </span>
              </span>
            </label>
          ))}
        </div>
        {deixamDeVir > 0 && (
          <p role="status" className="text-destructive">
            {deixamDeVir === 1 ? "1 obra desmarcada deixa de ser lida" : `${deixamDeVir} obras desmarcadas deixam de ser lidas`} do {erp}. Os lançamentos que já vieram ficam; os pedidos e contratos saem das contas.
          </p>
        )}

        <details className="rounded-xl border border-linha p-3">
          <summary className="cursor-pointer font-medium">Vincular cadastros do ERP a obras já existentes</summary>
          <p className="mt-2 text-muted-foreground">Use quando uma obra do EVCO junta mais de um cadastro do ERP (a obra e os centros de custo dela). Os valores se somam.</p>
          <div className="mt-3 grid gap-3">
            {encontradas.map((o) => (
              <div key={o.idOrigem} className="grid gap-2 border-b border-linha pb-3 sm:grid-cols-2 sm:items-center">
                <label htmlFor={`vinculo-${o.idOrigem}`} className="grid">
                  <span className="font-medium">{o.nome}</span>
                  <span className="text-xs text-muted-foreground">Número {o.idOrigem}</span>
                </label>
                <SelectField
                  id={`vinculo-${o.idOrigem}`}
                  value={escolhas[o.idOrigem] ?? NENHUMA}
                  onChange={(v) => setEscolhas((antes) => ({ ...antes, [o.idOrigem]: v }))}
                  options={[{ value: NENHUMA, label: "Não vincular" }, ...obrasRgo.map((r) => ({ value: r.id, label: `${r.codigo} — ${r.nome}` }))]}
                />
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={mapear} disabled={gravando !== null}>
                {gravando === "mapear" && <Loader2 className="animate-spin" />}
                Salvar vínculos
              </Button>
              {semVinculo.length > 0 && (
                <Button variant="outline" onClick={criar} disabled={gravando !== null}>
                  {gravando === "criar" && <Loader2 className="animate-spin" />}
                  Criar {semVinculo.length === 1 ? "1 obra" : `${semVinculo.length} obras`} no EVCO
                </Button>
              )}
            </div>
          </div>
        </details>
      </div>

      <DialogFooter className="sm:items-center">
        <span className="text-muted-foreground sm:mr-auto">{marcadas.size === 1 ? "1 obra marcada" : `${marcadas.size} obras marcadas`}</span>
        <Button variant="outline" onClick={fechar}>
          Cancelar
        </Button>
        <Button onClick={contratar} disabled={gravando !== null}>
          {gravando === "contratar" && <Loader2 className="animate-spin" />}
          Salvar obras contratadas
        </Button>
      </DialogFooter>
    </>
  );
}
