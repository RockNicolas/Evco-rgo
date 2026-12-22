const ROTULO_API = { bulk: "consultas em massa (BULK)", rest: "consultas REST" } as const;

/** A cota diária definida para a integração acabou: a sincronização para e continua na próxima. */
export class ErroLimiteDiario extends Error {
  constructor(
    readonly limite: number,
    readonly api: "rest" | "bulk" = "bulk",
  ) {
    super(`Limite diário de ${ROTULO_API[api]} atingido: ${limite}.`);
    this.name = "ErroLimiteDiario";
  }
}

/** Teto do dia (nulo = sem teto) e o que outras execuções já gastaram dele. */
export type CotaDiaria = { limite: number | null; usadasHoje: number };
const SEM_TETO: CotaDiaria = { limite: null, usadasHoje: 0 };

/**
 * Conta as consultas feitas ao ERP numa execução (cada tentativa conta, como na cota do ERP) e, se
 * houver limite diário, recusa a próxima antes de enviá-la.
 */
export class ContadorChamadas {
  rest = 0;
  bulk = 0;

  constructor(private readonly cotas: Partial<Record<"rest" | "bulk", CotaDiaria>> = {}) {}

  registrar(api: "rest" | "bulk"): void {
    const { limite, usadasHoje } = this.cotas[api] ?? SEM_TETO;
    if (limite !== null && usadasHoje + this[api] >= limite) throw new ErroLimiteDiario(limite, api);
    this[api]++;
  }
}
