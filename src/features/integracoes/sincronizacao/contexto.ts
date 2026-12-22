import { sql } from "drizzle-orm";
import type { getDb } from "@/server/db/client";
import type { ConfigIntegracao } from "../config";
import { ErroLimiteDiario } from "../erp/contador";
import { ErroHttp } from "../erp/http";
import type { ErpAdapter } from "../erp/tipos";
import type { SessaoCategorias, SessaoEtapas } from "./sessoes";

export type Db = ReturnType<typeof getDb>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export type Contagem = { lidos: number; gravados: number; ignorados: number; erros: number };

/** O que as etapas de uma execução compartilham. */
export type ContextoSync = {
  db: Db;
  adapter: ErpAdapter;
  integracaoId: string;
  empresaId: string;
  config: ConfigIntegracao;
  hoje: string;
  /** Obra (ou centro de custo) do ERP → obra do EVCO. Várias podem apontar para a mesma. */
  obras: Map<string, string>;
  categorias: SessaoCategorias;
  etapas: SessaoEtapas;
  diario: Diario;
  cont: Contagem;
  /** Grava contadores e diário na linha da execução (a tela acompanha). */
  salvar: () => Promise<void>;
};

type Nivel = "info" | "aviso" | "erro";

export class Diario {
  private itens: { em: string; nivel: Nivel; msg: string }[] = [];
  private omitidos = 0;

  add(nivel: Nivel, msg: string) {
    if (this.itens.length < 300) this.itens.push({ em: new Date().toISOString(), nivel, msg });
    else this.omitidos++;
  }

  json() {
    return this.omitidos > 0
      ? [...this.itens, { em: new Date().toISOString(), nivel: "aviso" as const, msg: `... e mais ${this.omitidos} mensagem(ns) omitida(s)` }]
      : this.itens;
  }
}

/** O ERP (ou o teto definido na integração) não aceita mais consultas hoje: parar sem perder o que já foi feito. */
export const ehLimiteDeUso = (erro: unknown): boolean => erro instanceof ErroLimiteDiario || (erro instanceof ErroHttp && erro.status === 429);

/**
 * Arrays em SQL cru: o Drizzle expande um array JS em lista de parâmetros (record), não em text[].
 * Passamos como JSON e abrimos no banco, o que também escala para milhares de ids.
 */
export const listaTexto = (valores: string[]) => sql`(select jsonb_array_elements_text(${JSON.stringify(valores)}::jsonb))`;
export const listaUuid = (valores: string[]) => sql`(select x::uuid from jsonb_array_elements_text(${JSON.stringify(valores)}::jsonb) as x)`;
