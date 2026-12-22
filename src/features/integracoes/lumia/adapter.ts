import {
  ErpNaoImplementado,
  type ErpAdapter,
  type LoteLancamentos,
  type ObraErp,
  type PlanejamentoErp,
  type ResultadoConexao,
} from "../erp/tipos";

const ROTULO = "Lumia";

/** Stub vazio: o cadastro da integração existe, mas nada é implementado até chegar a documentação. */
export class LumiaAdapter implements ErpAdapter {
  readonly erp = "lumia" as const;

  async testarConexao(): Promise<ResultadoConexao> {
    return { ok: false, erro: `A integração com a ${ROTULO} ainda não foi implementada: aguardando a documentação da API.` };
  }

  async listarObras(): Promise<ObraErp[]> {
    throw new ErpNaoImplementado(ROTULO, "listar obras");
  }

  async lerLancamentos(): Promise<LoteLancamentos> {
    throw new ErpNaoImplementado(ROTULO, "ler contas a pagar e a receber");
  }

  async lerPlanejamento(): Promise<PlanejamentoErp> {
    throw new ErpNaoImplementado(ROTULO, "ler orçamento e avanço");
  }
}
