import { and, asc, eq, sql } from "drizzle-orm";
import { naturezaDaCategoria, naturezaPorNome } from "@/features/categorias/natureza";
import { CATEGORIAS_PADRAO } from "@/features/categorias/service";
import { CATEGORIA_GRUPO_LABEL, type CategoriaGrupo, type LancamentoTipo } from "@/lib/domain";
import { categoria, etapa } from "@/server/db/schema";
import { grupoPorNome } from "../classificar";
import type { ConfigIntegracao } from "../config";
import type { Db } from "./contexto";

/** Resolve (e cria, se permitido) as categorias do EVCO a partir do plano financeiro do ERP. */
export class SessaoCategorias {
  private porCodigo = new Map<string, string>();
  private porGrupo = new Map<CategoriaGrupo, string>();
  criadas = 0;

  constructor(
    private readonly db: Db,
    private readonly empresaId: string,
    private readonly config: ConfigIntegracao,
  ) {}

  async resolver(itens: { codigo: string; nome: string; tipo: LancamentoTipo }[]): Promise<Map<string, string>> {
    const faltam = [...new Set(itens.map((i) => i.codigo))].filter((c) => !this.porCodigo.has(c));
    if (faltam.length > 0) {
      const existentes = await this.db
        .select({ id: categoria.id, codigo: categoria.codigoOrigem })
        .from(categoria)
        .where(and(eq(categoria.empresaId, this.empresaId), sql`${categoria.codigoOrigem} in ${faltam}`));
      for (const e of existentes) if (e.codigo) this.porCodigo.set(e.codigo, e.id);
    }
    for (const i of itens) {
      if (this.porCodigo.has(i.codigo)) continue;
      this.porCodigo.set(
        i.codigo,
        this.config.criarCategoriasAutomaticamente ? await this.criar(i.codigo, i.nome, i.tipo) : await this.doGrupo(i.tipo === "receita" ? "receita" : "outros"),
      );
    }
    return this.porCodigo;
  }

  private async criar(codigo: string, nome: string, tipo: LancamentoTipo): Promise<string> {
    const grupo = grupoPorNome(nome, tipo);
    let nomeFinal = nome.trim() || codigo;
    for (let tentativa = 0; tentativa < 2; tentativa++) {
      const [inserida] = await this.db
        .insert(categoria)
        .values({ empresaId: this.empresaId, nome: nomeFinal, grupo, natureza: naturezaDaCategoria(nome, grupo), codigoOrigem: codigo })
        .onConflictDoNothing()
        .returning({ id: categoria.id });
      if (inserida) {
        this.criadas++;
        return inserida.id;
      }
      // Já existe categoria com esse nome: adota se for "livre" (sem código de ERP) ou do mesmo código.
      const [existente] = await this.db
        .select({ id: categoria.id, codigo: categoria.codigoOrigem })
        .from(categoria)
        .where(and(eq(categoria.empresaId, this.empresaId), eq(categoria.nome, nomeFinal)));
      if (existente && (existente.codigo === null || existente.codigo === codigo)) {
        if (existente.codigo === null) await this.db.update(categoria).set({ codigoOrigem: codigo }).where(eq(categoria.id, existente.id));
        return existente.id;
      }
      nomeFinal = `${nome.trim()} (${codigo})`;
    }
    throw new Error(`Não foi possível criar a categoria "${nome}" (${codigo}).`);
  }

  /** Uma categoria qualquer do grupo (cria a padrão do grupo se a empresa ainda não tiver). */
  async doGrupo(grupo: CategoriaGrupo): Promise<string> {
    const cache = this.porGrupo.get(grupo);
    if (cache) return cache;
    const [existente] = await this.db
      .select({ id: categoria.id })
      .from(categoria)
      .where(and(eq(categoria.empresaId, this.empresaId), eq(categoria.grupo, grupo)))
      .orderBy(asc(categoria.createdAt))
      .limit(1);
    let id = existente?.id;
    if (!id) {
      const padrao = CATEGORIAS_PADRAO.find((c) => c.grupo === grupo) ?? { nome: CATEGORIA_GRUPO_LABEL[grupo], grupo };
      const [criada] = await this.db
        .insert(categoria)
        .values({ empresaId: this.empresaId, ...padrao })
        .onConflictDoNothing()
        .returning({ id: categoria.id });
      id =
        criada?.id ??
        (await this.db.select({ id: categoria.id }).from(categoria).where(and(eq(categoria.empresaId, this.empresaId), eq(categoria.nome, padrao.nome))))[0]!.id;
    }
    this.porGrupo.set(grupo, id);
    return id;
  }
}

export class SessaoEtapas {
  private cache = new Map<string, string>();
  constructor(private readonly db: Db, private readonly empresaId: string) {}

  async resolver(obraId: string, codigo: string, nome: string | null): Promise<string> {
    const chave = `${obraId}|${codigo}`;
    const cache = this.cache.get(chave);
    if (cache) return cache;
    const buscar = async () =>
      (await this.db.select({ id: etapa.id }).from(etapa).where(and(eq(etapa.obraId, obraId), eq(etapa.codigo, codigo))))[0]?.id;
    let id = await buscar();
    if (!id) {
      await this.db
        .insert(etapa)
        .values({ empresaId: this.empresaId, obraId, codigo, nome: nome ?? `Etapa ${codigo}`, natureza: naturezaPorNome(nome ?? "") ?? "direto" })
        .onConflictDoNothing();
      id = await buscar();
    }
    this.cache.set(chave, id!);
    return id!;
  }
}
