import { describe, expect, it } from "vitest";
import { destinoDaBaixa } from "./baixas";

const destino = (nome: string | null, tipo: "custo" | "receita" = "custo", pagos: string[] = []) => destinoDaBaixa(nome, tipo, pagos);

describe("destinoDaBaixa", () => {
  it("pagamento, recebimento e adiantamento são dinheiro", () => {
    for (const nome of ["Pagamento", "PAGAMENTO PARCIAL", "Pagto. eletrônico", "Recebimento", "Adiantamento", "Adiantamento a fornecedor"]) {
      expect(destino(nome), nome).toEqual({ destino: "pago", conhecida: true });
    }
  });

  it("o que só quita a parcela fica fora", () => {
    for (const nome of ["Cancelamento", "Substituição", "Reparcelamento", "Distrato", "Abatimento", "Estorno de pagamento", "Transferência de saldo"]) {
      expect(destino(nome), nome).toEqual({ destino: "fora", conhecida: true });
    }
  });

  it("tipo desconhecido fica fora e é marcado para o administrador decidir", () => {
    expect(destino("Dação em pagamento")).toEqual({ destino: "fora", conhecida: false });
  });

  it("a configuração da integração vale mais que a regra (sem ligar para acento e maiúscula)", () => {
    expect(destino("DACAO EM PAGAMENTO", "custo", ["Dação em pagamento"])).toEqual({ destino: "pago", conhecida: true });
    expect(destino("Cancelamento", "custo", ["cancelamento"])).toEqual({ destino: "pago", conhecida: true });
  });

  it("abatimento de adiantamento: receita sem caixa; no custo não conta de novo", () => {
    expect(destino("Abatimento de adiantamento", "receita")).toEqual({ destino: "sem_caixa", conhecida: true });
    expect(destino("Abatimento de adiantamento", "custo")).toEqual({ destino: "fora", conhecida: true });
  });

  it("sem o nome do tipo, conta como pagamento", () => {
    expect(destino(null).destino).toBe("pago");
    expect(destino("   ").destino).toBe("pago");
  });
});
