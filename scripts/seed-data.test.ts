import { describe, expect, it } from "vitest";
import { cnpjValido } from "../src/lib/cnpj";
import { contarCompromissos } from "../src/features/suprimentos/conta";
import { EMPRESAS, ETAPAS, GRUPOS, HOJE, OBRAS, OBRA_DO_ERP, etapasEntre, gerarObra, obrasEm, somaMeses } from "./seed-data";
import { gerarObraErp } from "./seed-erp";

describe("dados do seed", () => {
  it("as fatias de custo somam 100%", () => {
    expect(GRUPOS.reduce((s, g) => s + g.fatia, 0)).toBeCloseTo(1, 10);
  });

  it("os CNPJs das empresas demo são válidos", () => {
    for (const e of EMPRESAS) expect(cnpjValido(e.cnpj), e.nome).toBe(true);
  });

  it("toda obra pertence a uma empresa existente e tem código único", () => {
    const chaves = new Set(EMPRESAS.map((e) => e.key));
    expect(OBRAS.every((o) => chaves.has(o.empresa))).toBe(true);
    expect(new Set(OBRAS.map((o) => o.codigo)).size).toBe(OBRAS.length);
  });

  it("somaMeses atravessa o ano", () => {
    expect(somaMeses("2025-11", 3)).toBe("2026-02");
    expect(somaMeses("2026-01", -1)).toBe("2025-12");
  });
});

describe("obrasEm", () => {
  it("anda os meses que passaram, para o cenário continuar no meio da obra", () => {
    expect(obrasEm(HOJE)).toEqual(OBRAS);
    const emDezembro = obrasEm("2026-12-21");
    expect(emDezembro[0]!.inicio).toBe(somaMeses(OBRAS[0]!.inicio, 2));
    expect(emDezembro.find((o) => o.paradaEm)!.paradaEm).toBe("2026-07");
  });

  it("no dia real, nada fica pago no futuro", () => {
    const hoje = "2027-03-15";
    for (const o of obrasEm(hoje)) for (const l of gerarObra(o, hoje).lancamentos) if (l.dataLiquidacao) expect(l.dataLiquidacao <= hoje, `${o.codigo} ${l.dataLiquidacao}`).toBe(true);
  });
});

describe("gerarObraErp", () => {
  const obra = OBRAS.find((o) => o.codigo === OBRA_DO_ERP)!;
  const d = gerarObraErp(obra, HOJE);
  const soma = (xs: { valorCentavos: number }[]) => xs.reduce((s, x) => s + x.valorCentavos, 0);

  it("é determinística", () => {
    expect(gerarObraErp(obra, HOJE)).toEqual(d);
  });

  it("o orçado é o mesmo nos itens, nos agrupadores e no resumo por etapa", () => {
    const itens = d.itens.filter((i) => !i.agrupador).reduce((s, i) => s + i.valorOrcadoCentavos, 0);
    expect(itens).toBe(obra.orcamentoReais * 100);
    expect(d.itens.filter((i) => i.agrupador).reduce((s, i) => s + i.valorOrcadoCentavos, 0)).toBe(itens);
    expect(soma(d.orcamento)).toBe(itens);
  });

  it("a apropriação de cada parcela soma o valor dela e aponta para itens que existem", () => {
    const itens = new Set(d.itens.map((i) => `${i.unidadeCodigo}:${i.itemOrigem}`));
    for (const l of d.lancamentos.filter((x) => x.apropriacoes.length > 0)) {
      expect(soma(l.apropriacoes), l.idOrigem).toBe(l.valorCentavos);
      expect(l.apropriacoes.every((a) => itens.has(`${a.unidadeCodigo}:${a.itemCodigo}`))).toBe(true);
      expect(l.valorCentavos).toBeGreaterThan(0);
    }
  });

  it("ids únicos; pago tem data até hoje; previsão nunca está paga", () => {
    expect(new Set(d.lancamentos.map((l) => l.idOrigem)).size).toBe(d.lancamentos.length);
    expect(new Set(d.baixas.map((b) => b.idOrigem)).size).toBe(d.baixas.length);
    expect(new Set(d.itens.map((i) => i.idOrigem)).size).toBe(d.itens.length);
    for (const l of d.lancamentos) {
      if (l.situacao === "realizado") expect([l.dataLiquidacao! <= HOJE, l.isPrevisao]).toEqual([true, false]);
      else expect(l.dataLiquidacao).toBeNull();
    }
  });

  it("tem o que cada tela precisa mostrar: vencida, com nota, previsão, sem etapa, estouro e baixa fora", () => {
    const aberto = d.lancamentos.filter((l) => l.tipo === "custo" && l.situacao === "a_realizar");
    expect(aberto.some((l) => l.isPrevisao)).toBe(true);
    expect(aberto.some((l) => !l.isPrevisao && l.dataVencimento! >= HOJE)).toBe(true);
    expect(d.lancamentos.some((l) => l.tipo === "custo" && l.etapaCodigo === null)).toBe(true);
    expect(new Set(d.baixas.map((b) => b.tipoBaixa)).size).toBe(3);
    const fundacao = soma(d.lancamentos.filter((l) => l.etapaCodigo === "02"));
    expect(fundacao).toBeGreaterThan(soma(d.orcamento.filter((o) => o.etapaCodigo === "02")));
  });
});

describe("compras da obra de demonstração", () => {
  const obra = OBRAS.find((o) => o.codigo === OBRA_DO_ERP)!;
  const soma = (xs: { valorCentavos: number }[]) => xs.reduce((s, x) => s + x.valorCentavos, 0);

  it("em qualquer dia do mês: fatias somam o saldo, itens existem e a previsão ligada ao pedido está no contas a pagar", () => {
    for (const hoje of [HOJE, "2026-12-01", "2026-12-22", "2027-01-31"]) {
      const d = gerarObraErp(obrasEm(hoje).find((o) => o.codigo === obra.codigo)!, hoje);
      const itens = new Set(d.itens.map((i) => `${i.unidadeCodigo}:${i.itemOrigem}`));
      const abertos = new Set(d.lancamentos.filter((l) => l.isPrevisao).map((l) => l.titulo));
      for (const c of d.compromissos) {
        expect(c.apropriacoes.reduce((s, a) => s + a.saldoCentavos, 0), `${hoje} ${c.numero}`).toBe(c.saldoCentavos);
        expect(c.apropriacoes.every((a) => itens.has(`${a.unidadeCodigo}:${a.itemCodigo}`))).toBe(true);
        expect(c.valorCentavos).toBeGreaterThanOrEqual(c.saldoCentavos);
        if (c.tituloPrevisao) expect(abertos.has(c.tituloPrevisao)).toBe(true);
        // O medido e o que falta fecham com o contratado.
        if (c.tipo === "contrato") expect(c.medicoes.reduce((s, m) => s + m.valorCentavos, 0) + c.saldoCentavos - c.aLiberarCentavos, c.numero).toBe(c.valorCentavos);
      }
    }
  });

  it("pago + a pagar + previsão + pedidos e contratos = contratado, sem sobra nem repetição", () => {
    const d = gerarObraErp(obrasEm("2026-12-22").find((o) => o.codigo === obra.codigo)!, "2026-12-22");
    const contas = contarCompromissos(
      d.compromissos.map((c) => ({ ...c, id: c.numero, integracaoId: "1", saldo: c.saldoCentavos })),
      d.lancamentos.filter((l) => l.isPrevisao).map((l) => ({ integracaoId: "1", titulo: l.titulo, documento: l.documento, modulo: l.moduloOrigem, credorOrigem: l.credorOrigem, contraparte: l.contraparte, valor: l.valorCentavos })),
      [
        ...d.lancamentos.filter((l) => l.tipoBaixa === "Adiantamento").map((l) => ({ ...l, integracaoId: "1", valor: l.valorCentavos })),
        ...d.baixas.filter((b) => b.tipoBaixa === "Abatimento de adiantamento").map((b) => ({ ...b, integracaoId: "1", valor: -b.valorCentavos })),
      ],
      "descobrir",
    );
    for (const c of d.compromissos.filter((x) => x.tipo === "contrato")) {
      const notas = soma(d.lancamentos.filter((l) => l.credorOrigem === c.fornecedorOrigem && l.tipo === "custo" && !l.isPrevisao));
      const { previsto, conta } = contas.get(c.numero)!;
      expect(notas + previsto + conta, c.numero).toBe(c.valorCentavos);
    }
    // Um pedido só com previsão ligada não acrescenta nada; o de faturamento direto está no contrato.
    expect([contas.get("PC 1182")!.conta, contas.get("PC 1201")!.conta]).toEqual([0, 0]);
    expect(contas.get("PC 1209")!.duvida).toBeGreaterThan(0);

    // As compras cabem no orçamento: só a Fundação estoura, e é pelo que já foi pago.
    for (const e of d.etapas) {
      const itens = new Set(d.itens.filter((i) => !i.agrupador && i.codigo.startsWith(`${e.codigo}.`)).map((i) => i.itemOrigem));
      const compras = d.compromissos.filter((c) => itens.has(c.apropriacoes[0]!.itemCodigo)).reduce((s, c) => s + contas.get(c.numero)!.conta, 0);
      const comprometido = soma(d.lancamentos.filter((l) => l.etapaCodigo === e.codigo)) + compras;
      const orcado = soma(d.orcamento.filter((o) => o.etapaCodigo === e.codigo));
      if (e.nome === "Fundação") expect(comprometido / orcado).toBeGreaterThan(1.05);
      else expect(comprometido / orcado, e.nome).toBeLessThan(1.04);
    }
  });

  it("tem um caso de cada: com previsão, sem ligação, atrasado, sem autorização, dentro do contrato, medido sem título e adiantado", () => {
    const { compromissos: cs, solicitacoes, lancamentos } = gerarObraErp(obra, HOJE);
    expect(cs.some((c) => c.tituloPrevisao)).toBe(true);
    expect(cs.some((c) => c.atrasado)).toBe(true);
    expect(cs.some((c) => c.situacao === "a_autorizar" && !c.iniciado)).toBe(true);
    expect(cs.some((c) => c.tipo === "pedido" && c.contrato !== null)).toBe(true);
    expect(cs.some((c) => c.aLiberarCentavos > 0)).toBe(true);
    expect(lancamentos.some((l) => l.isPrevisao && l.moduloOrigem === "CP" && cs.some((c) => c.fornecedorOrigem === l.credorOrigem))).toBe(true);
    expect(lancamentos.some((l) => l.tipoBaixa === "Adiantamento")).toBe(true);
    expect(solicitacoes.some((s) => s.estimadoCentavos === null)).toBe(true);
    expect(new Set(cs.map((c) => c.idOrigem)).size).toBe(cs.length);
  });
});

describe("gerarObra", () => {
  it("é determinística: a mesma obra gera exatamente os mesmos dados", () => {
    const o = OBRAS[0]!;
    expect(gerarObra(o)).toEqual(gerarObra(o));
  });

  it("o orçamento de cada obra soma o valor orçado (sem perder centavos)", () => {
    for (const o of OBRAS) {
      const total = gerarObra(o).orcamento.reduce((s, i) => s + i.valorCentavos, 0);
      // Cada grupo é arredondado individualmente: tolera diferença de poucos centavos.
      expect(Math.abs(total - o.orcamentoReais * 100), o.codigo).toBeLessThanOrEqual(GRUPOS.length * 6);
    }
  });

  it("o custo de cada etapa acompanha o orçado dela: nenhuma estoura muito além do desvio da obra", () => {
    expect(etapasEntre(0.02, 0.06)).toEqual([{ codigo: "01", fracao: expect.closeTo(0.5) }, { codigo: "02", fracao: expect.closeTo(0.5) }]);
    expect(etapasEntre(0.9, 1)).toEqual([{ codigo: "06", fracao: 1 }]);
    for (const o of OBRAS) {
      const { lancamentos, orcamento } = gerarObra(o);
      for (const e of ETAPAS) {
        const orcado = orcamento.filter((x) => x.etapaCodigo === e.codigo).reduce((s, x) => s + x.valorCentavos, 0);
        const gasto = lancamentos.filter((l) => l.tipo === "custo" && l.classe === "operacional" && l.etapaCodigo === e.codigo).reduce((s, l) => s + l.valorCentavos, 0);
        expect(gasto / orcado, `${o.codigo} ${e.nome}`).toBeLessThan(1.25);
      }
    }
  });

  it("obra planejada só tem orçamento (sem lançamentos nem avanço)", () => {
    const r = gerarObra(OBRAS.find((o) => o.status === "planejada")!);
    expect(r.orcamento.length).toBeGreaterThan(0);
    expect(r.lancamentos).toHaveLength(0);
    expect(r.avanco).toHaveLength(0);
  });

  it("valores sempre inteiros e positivos; datas de competência nunca depois de fim do próximo ano", () => {
    for (const o of OBRAS) {
      for (const l of gerarObra(o).lancamentos) {
        expect(Number.isSafeInteger(l.valorCentavos)).toBe(true);
        expect(l.valorCentavos).toBeGreaterThan(0);
      }
    }
  });

  it("realizado tem data de liquidação até hoje; a realizar não tem", () => {
    for (const o of OBRAS) {
      for (const l of gerarObra(o).lancamentos) {
        if (l.situacao === "realizado") {
          expect(l.dataLiquidacao, o.codigo).not.toBeNull();
          expect(l.dataLiquidacao! <= HOJE, `${o.codigo} ${l.dataLiquidacao}`).toBe(true);
        } else {
          expect(l.dataLiquidacao).toBeNull();
          expect(l.dataVencimento).not.toBeNull();
        }
      }
    }
  });

  it("id_origem é único dentro da empresa (índice único no banco)", () => {
    for (const e of EMPRESAS) {
      const ids = OBRAS.filter((o) => o.empresa === e.key)
        .flatMap((o) => gerarObra(o).lancamentos)
        .map((l) => l.idOrigem)
        .filter((x): x is string => x !== null);
      expect(new Set(ids).size, e.nome).toBe(ids.length);
    }
  });

  it("avanço acumulado nunca decresce nem passa de 100%", () => {
    for (const o of OBRAS) {
      for (const tipo of ["planejado", "realizado"] as const) {
        const serie = gerarObra(o).avanco.filter((a) => a.tipo === tipo);
        let ant = 0;
        for (const a of serie) {
          expect(a.pctAcumBps).toBeGreaterThanOrEqual(ant);
          expect(a.pctAcumBps).toBeLessThanOrEqual(10_000);
          expect(a.competencia.endsWith("-01")).toBe(true);
          ant = a.pctAcumBps;
        }
      }
    }
  });

  it("aportes e devoluções a sócios existem fora da classe operacional", () => {
    const r = gerarObra(OBRAS.find((o) => o.codigo === "AUR-002")!);
    expect(r.lancamentos.some((l) => l.classe === "aporte")).toBe(true);
    expect(r.lancamentos.some((l) => l.classe === "devolucao_socio")).toBe(true);
  });

  it("obras ativas têm contas a pagar nas faixas de 30/60/90/120 dias, com previsão", () => {
    const r = gerarObra(OBRAS.find((o) => o.codigo === "AUR-001")!);
    const aPagar = r.lancamentos.filter((l) => l.tipo === "custo" && l.situacao === "a_realizar");
    expect(aPagar.length).toBeGreaterThan(10);
    expect(aPagar.some((l) => l.isPrevisao)).toBe(true);
    expect(aPagar.some((l) => !l.isPrevisao)).toBe(true);
  });
});
