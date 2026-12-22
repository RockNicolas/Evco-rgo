/** A cota diária definida para a integração acabou: a sincronização para e continua na próxima. */
export class ErroLimiteDiario extends Error {
  constructor(readonly limite: number) {
    super(`Limite diário de consultas em massa (BULK) atingido: ${limite}.`);
    this.name = "ErroLimiteDiario";
  }
}

/**
 * Conta as consultas feitas ao ERP numa execução (cada tentativa conta, como na cota do ERP) e, se
 * houver limite diário, recusa a próxima antes de enviá-la.
 */
export class ContadorChamadas {
  rest = 0;
  bulk = 0;

  /** `limiteBulk`: limite do dia (nulo = sem limite); `usadasHoje`: o que outras execuções já gastaram. */
  constructor(
    private readonly limiteBulk: number | null = null,
    private readonly usadasHoje = 0,
  ) {}

  registrar(api: "rest" | "bulk"): void {
    if (api === "bulk" && this.limiteBulk !== null && this.usadasHoje + this.bulk >= this.limiteBulk) throw new ErroLimiteDiario(this.limiteBulk);
    this[api]++;
  }
}
