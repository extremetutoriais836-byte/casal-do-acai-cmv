import { describe, it, expect } from "vitest";
import {
  arredondar90,
  emCentavos,
  calcularCopo,
  cmvNoPreco,
  custoPor100,
  divisaoDoPreco,
  resumoMeta,
  simularDesconto,
  situacaoDoPreco,
  sobraNoPreco,
  taxaEntrega,
  type FichaCalc,
  type InsumoCalc,
  type LojaCalc,
} from "./calculo";
import { chaveLucro, perguntarLucro } from "./lucro";

/**
 * O exemplo de referência da spec (§3.4) virou teste. Se algum número
 * aqui mudar sem que a spec mude, o motor regrediu.
 *
 * A spec manda tolerância 0,01. NÃO usar `toBeCloseTo(x, 0.01)` para isso:
 * o segundo argumento é número de CASAS, não tolerância — `0.01` casas dá
 * uma margem de ~0,49, que esconderia erro de verdade. Daí os dois
 * ajudantes abaixo.
 */

/**
 * |real − esperado| < tol. É a tolerância da spec, de verdade.
 * Aceita null para pegar o caso em que o motor devolve nulo onde devia
 * devolver número: a asserção falha em vez de passar por coerção.
 */
function perto(real: number | null | undefined, esperado: number, tol = 0.01): void {
  expect(real).not.toBeNull();
  expect(real).not.toBeUndefined();
  expect(Math.abs((real as number) - esperado)).toBeLessThan(tol);
}

/** O valor COMO APARECE na tela (a spec arredonda só na exibição). */
function exibe(n: number, casas = 2): number {
  return Number(n.toFixed(casas));
}

/* ------------------------------------------------------------------ *
 *  Insumos do exemplo
 * ------------------------------------------------------------------ */

const INSUMOS: InsumoCalc[] = [
  { id: "acai", nome: "Açaí (polpa)", custoUnitario: 98.0 / 10_000, unidadeBase: "g" },
  { id: "leite", nome: "Leite em pó", custoUnitario: 27.5 / 1_000, unidadeBase: "g" },
  { id: "ninho", nome: "Creme de ninho", custoUnitario: 221.0 / 2_600, unidadeBase: "g" },
  { id: "banana", nome: "Banana", custoUnitario: 15.0 / 1_000, unidadeBase: "g" },
  { id: "granola", nome: "Granola", custoUnitario: 14.0 / 1_000, unidadeBase: "g" },
  { id: "copo", nome: "Copo 300 ml + tampa", custoUnitario: 100.0 / 100, unidadeBase: "un" },
  { id: "colher", nome: "Colher", custoUnitario: 83.0 / 500, unidadeBase: "un" },
  { id: "saco", nome: "Saco kraft", custoUnitario: 1_000.0 / 5_000, unidadeBase: "un" },
];

const copo300 = (over: Partial<FichaCalc> = {}): FichaCalc => ({
  id: "f300",
  nome: "Copo de açaí 300 ml",
  tamanhoMl: 300,
  adicionaisGratisMax: 3,
  itens: [
    { insumoId: "acai", quantidade: 160, tipo: "base" },
    { insumoId: "leite", quantidade: 10, tipo: "base" },
    { insumoId: "copo", quantidade: 1, tipo: "base" },
    { insumoId: "colher", quantidade: 1, tipo: "base" },
    { insumoId: "saco", quantidade: 1, tipo: "base" },
    // De propósito só 3 adicionais: cobre o caso "tantos quanto o máximo".
    { insumoId: "ninho", quantidade: 30, tipo: "adicional_gratis" },
    { insumoId: "banana", quantidade: 30, tipo: "adicional_gratis" },
    { insumoId: "granola", quantidade: 30, tipo: "adicional_gratis" },
  ],
  ...over,
});

const LOJA: LojaCalc = {
  modeloEntrega: "plataforma",
  taxaPlataforma: 30,
  metaLucro: 5.0,
  folgaPct: 10,
  gastoFixoMes: 800,
  coposMes: 400,
  metaMensal: 3000,
};

/* ------------------------------------------------------------------ *
 *  Custos unitários (§3.4, primeira tabela)
 * ------------------------------------------------------------------ */

describe("custo unitário dos insumos do exemplo", () => {
  const esperado: Record<string, number> = {
    acai: 0.0098,
    leite: 0.0275,
    ninho: 0.085,
    banana: 0.015,
    granola: 0.014,
    copo: 1.0,
    colher: 0.166,
    saco: 0.2,
  };
  for (const i of INSUMOS) {
    it(`${i.nome} = ${esperado[i.id]} por ${i.unidadeBase}`, () => {
      expect(i.custoUnitario).toBeCloseTo(esperado[i.id], 6);
    });
  }
});

describe("custoPor100", () => {
  it("multiplica por 100 em g e ml", () => {
    expect(custoPor100(0.0098, "g")).toBeCloseTo(0.98, 6);
    expect(custoPor100(0.0098, "ml")).toBeCloseTo(0.98, 6);
  });
  it("não multiplica unidade avulsa", () => {
    expect(custoPor100(1.0, "un")).toBeCloseTo(1.0, 6);
  });
});

/* ------------------------------------------------------------------ *
 *  arredondar90
 * ------------------------------------------------------------------ */

describe("arredondar90", () => {
  const casos: [number, number][] = [
    [19.49, 19.9],
    [19.9, 19.9], // já termina em ,90: NÃO sobe (armadilha de float)
    [19.95, 20.9],
    [22.34, 22.9],
    [20.417, 20.9],
    [12.54, 12.9],
    [0.9, 0.9],
  ];
  for (const [entrada, saida] of casos) {
    it(`${entrada} -> ${saida}`, () => {
      expect(arredondar90(entrada)).toBeCloseTo(saida, 6);
    });
  }
  it("devolve NaN para entrada não finita", () => {
    expect(Number.isNaN(arredondar90(NaN))).toBe(true);
  });

  it("não sobe um real quando a divisão cai um fio acima de um ,90", () => {
    // 14,63 / 0,7 = 20.900000000000002 em ponto flutuante.
    const p = 14.63 / 0.7;
    expect(p).toBeGreaterThan(20.9); // confirma que o caso é real
    expect(arredondar90(p)).toBeCloseTo(20.9, 9);
  });
});

/* ------------------------------------------------------------------ *
 *  Exemplo de referência completo (§3.4)
 * ------------------------------------------------------------------ */

describe("exemplo de referência da spec §3.4", () => {
  const r = calcularCopo(copo300(), INSUMOS, LOJA);

  it("custoBase = 3,209", () => expect(r.custoBase).toBeCloseTo(3.209, 3));
  it("custoAdicionais = 3,42 (os 3 cadastrados)", () =>
    expect(r.custoAdicionais).toBeCloseTo(3.42, 3));
  it("custoIngredientes = 6,629", () => expect(r.custoIngredientes).toBeCloseTo(6.629, 3));
  it("custoCopo = 7,29 (com folga de 10 %)", () => perto(r.custoCopo, 7.29));
  it("fixoPorCopo = 2,00", () => perto(r.fixoPorCopo, 2.0));
  it("custoTotal = 9,29", () => perto(r.custoTotal, 9.29));
  it("precoIdealBruto = 20,41", () => perto(r.precoIdealBruto, 20.41));
  it("precoSugerido = 20,90", () => perto(r.precoSugerido, 20.9));
  it("sobra = 5,34", () => perto(r.sobra, 5.34));
  it("piso = 13,27", () => perto(r.piso, 13.27));
  it("cmvPct = 34,9 % na tela", () => expect(exibe(r.cmvPct, 1)).toBe(34.9));
  it("taxa = 30 % e fator = 0,7", () => {
    perto(r.taxa, 30);
    expect(r.fator).toBeCloseTo(0.7, 6);
  });
  it("margemPct = sobra / preço", () => perto(r.margemPct, (r.sobra / 20.9) * 100, 1e-9));

  it("conta os 3 adicionais e marca todos", () => {
    expect(r.adicionaisContados).toBe(3);
    expect(r.adicionais.every((a) => a.contado)).toBe(true);
  });

  it("ordena os adicionais do mais caro para o mais barato", () => {
    expect(r.adicionais.map((a) => a.nome)).toEqual([
      "Creme de ninho",
      "Banana",
      "Granola",
    ]);
  });

  it("os percentuais das linhas somam 100 %", () => {
    const soma = [...r.itensBase, ...r.adicionais].reduce((a, l) => a + l.pctDoCusto, 0);
    expect(soma).toBeCloseTo(100, 9);
  });

  it("meta mensal: 518 copos, 18 por dia (o aluguel entra uma vez só)", () => {
    const m = resumoMeta([r], LOJA.metaMensal, LOJA.gastoFixoMes);
    expect(m.possivel).toBe(true);
    expect(m.coposNecessarios).toBe(518);
    expect(m.coposPorDia).toBe(18);
    // Prova: vendendo 518, o caixa paga os R$ 800 e deixa os R$ 3.000. Com 517, não.
    const noBolso = (n: number) => n * (r.precoSugerido * r.fator - r.custoCopo) - LOJA.gastoFixoMes;
    expect(noBolso(518)).toBeGreaterThanOrEqual(3000);
    expect(noBolso(517)).toBeLessThan(3000);
  });

  it("para onde vai cada real: as quatro partes somam o preço", () => {
    const d = divisaoDoPreco(r);
    expect(d.copo + d.loja + d.app + d.voce).toBeCloseTo(r.precoSugerido, 9);
  });

  // Comparação EXATA do que aparece na tela, não com tolerância: com
  // tolerância de 0,01 o teste aceitava R$ 17,76 / R$ 3,14, um centavo
  // abaixo da spec, e foi só olhando a tela que o erro apareceu.
  it("desconto de 15 % -> R$ 17,77 e sobra R$ 3,15 na tela, ganha", () => {
    const d = simularDesconto(r, 15);
    expect(exibe(d.preco)).toBe(17.77);
    expect(exibe(d.sobra)).toBe(3.15);
    expect(d.situacao).toBe("ganha");
  });

  it("desconto de 40 % -> R$ 12,54 e sobra -R$ 0,51 na tela, perde", () => {
    const d = simularDesconto(r, 40);
    expect(exibe(d.preco)).toBe(12.54);
    expect(exibe(d.sobra)).toBe(-0.51);
    expect(d.situacao).toBe("perde");
  });

  it("os números principais batem centavo a centavo na tela", () => {
    expect(exibe(r.custoCopo)).toBe(7.29);
    expect(exibe(r.fixoPorCopo)).toBe(2.0);
    expect(exibe(r.custoTotal)).toBe(9.29);
    expect(exibe(r.precoSugerido)).toBe(20.9);
    expect(exibe(r.sobra)).toBe(5.34);
    expect(exibe(r.piso)).toBe(13.27);
  });

  it("desconto zero devolve o preço sugerido", () => {
    const d = simularDesconto(r, 0);
    perto(d.preco, 20.9);
    perto(d.sobra, r.sobra);
  });
});

/* ------------------------------------------------------------------ *
 *  Casos de borda obrigatórios (§3.4, último parágrafo)
 * ------------------------------------------------------------------ */

describe("casos de borda", () => {
  it("coposMes = null -> fixoPorCopo 0 e custoTotal = custoCopo", () => {
    const r = calcularCopo(copo300(), INSUMOS, { ...LOJA, coposMes: null });
    expect(r.fixoPorCopo).toBe(0);
    expect(r.custoTotal).toBeCloseTo(r.custoCopo, 6);
    // 7,2919 + 5 = 12,2919 / 0,7 = 17,56 -> 17,90
    perto(r.precoSugerido, 17.9);
  });

  it("coposMes = 0 -> fixoPorCopo 0 (não divide por zero)", () => {
    const r = calcularCopo(copo300(), INSUMOS, { ...LOJA, coposMes: 0 });
    expect(r.fixoPorCopo).toBe(0);
    expect(Number.isFinite(r.precoSugerido)).toBe(true);
  });

  it("adicionaisGratisMax = 0 -> custoAdicionais 0 e nenhum marcado", () => {
    const r = calcularCopo(copo300({ adicionaisGratisMax: 0 }), INSUMOS, LOJA);
    expect(r.custoAdicionais).toBe(0);
    expect(r.adicionaisContados).toBe(0);
    expect(r.adicionais.some((a) => a.contado)).toBe(false);
    expect(r.custoCopo).toBeCloseTo(3.209 * 1.1, 3);
  });

  it("2 adicionais cadastrados e máx 3 -> soma os 2", () => {
    const ficha = copo300({
      adicionaisGratisMax: 3,
      itens: copo300().itens.filter((i) => i.insumoId !== "granola"),
    });
    const r = calcularCopo(ficha, INSUMOS, LOJA);
    expect(r.adicionaisContados).toBe(2);
    expect(r.custoAdicionais).toBeCloseTo(2.55 + 0.45, 3);
  });

  it("baixar o máximo de 3 para 2 muda o custo na hora (aceite §6.2)", () => {
    const com3 = calcularCopo(copo300({ adicionaisGratisMax: 3 }), INSUMOS, LOJA);
    const com2 = calcularCopo(copo300({ adicionaisGratisMax: 2 }), INSUMOS, LOJA);

    // sai o mais barato dos três (granola, 0,42)
    perto(com3.custoAdicionais - com2.custoAdicionais, 0.42, 1e-9);
    // e o custo do copo cai esse valor mais a folga de 10 %
    perto(com3.custoCopo - com2.custoCopo, 0.42 * 1.1, 1e-9);
    // o preço sugerido acompanha
    expect(com2.precoSugerido).toBeLessThanOrEqual(com3.precoSugerido);
  });

  it("4 adicionais cadastrados e máx 2 -> soma só os 2 mais caros", () => {
    const ficha = copo300({
      adicionaisGratisMax: 2,
      itens: [
        ...copo300().itens,
        { insumoId: "leite", quantidade: 20, tipo: "adicional_gratis" as const },
      ],
    });
    const r = calcularCopo(ficha, INSUMOS, LOJA);
    expect(r.adicionaisContados).toBe(2);
    // ninho 2,55 + leite 0,55 (mais caros que banana 0,45 e granola 0,42)
    expect(r.custoAdicionais).toBeCloseTo(2.55 + 0.55, 3);
    const contados = r.adicionais.filter((a) => a.contado).map((a) => a.nome);
    expect(contados).toEqual(["Creme de ninho", "Leite em pó"]);
  });

  it("taxa = 0 (balcão) -> fator 1 e sobra = preço - custo", () => {
    const r = calcularCopo(copo300(), INSUMOS, { ...LOJA, taxaPlataforma: 0 });
    expect(r.fator).toBeCloseTo(1, 6);
    expect(r.sobra).toBeCloseTo(r.precoSugerido - r.custoTotal, 6);
    expect(r.piso).toBeCloseTo(r.custoTotal, 6);
  });

  it("modeloEntrega = 'propria' ignora taxaPlataforma", () => {
    const r = calcularCopo(copo300(), INSUMOS, {
      ...LOJA,
      modeloEntrega: "propria",
      taxaPlataforma: 45,
    });
    perto(r.taxa, 15.5);
    perto(taxaEntrega({ modeloEntrega: "propria", taxaPlataforma: 45 }), 15.5);
    perto(taxaEntrega({ modeloEntrega: "plataforma", taxaPlataforma: 45 }), 45);
  });

  it("folga desligada reduz o custo em exatamente 10/110 (aceite §6.2)", () => {
    const com = calcularCopo(copo300(), INSUMOS, LOJA);
    const sem = calcularCopo(copo300(), INSUMOS, { ...LOJA, folgaPct: 0 });
    expect(sem.custoCopo).toBeCloseTo(com.custoCopo * (1 - 10 / 110), 6);
    expect(sem.folga).toBe(0);
  });

  it("a ordem dos itens não altera o resultado (aceite §6.2)", () => {
    const normal = calcularCopo(copo300(), INSUMOS, LOJA);
    const invertida = calcularCopo(
      copo300({ itens: [...copo300().itens].reverse() }),
      INSUMOS,
      LOJA
    );
    expect(invertida.custoCopo).toBeCloseTo(normal.custoCopo, 6);
    expect(invertida.precoSugerido).toBeCloseTo(normal.precoSugerido, 6);
  });

  it("meta de lucro da ficha sobrepõe a da loja", () => {
    const r = calcularCopo(copo300({ metaLucro: 8 }), INSUMOS, LOJA);
    expect(r.metaPropria).toBe(true);
    perto(r.metaLucro, 8);
    // (9,2919 + 8) / 0,7 = 24,70 -> 24,90
    perto(r.precoSugerido, 24.9);
  });

  it("metaLucro = 0 na ficha é respeitado (não cai no padrão da loja)", () => {
    const r = calcularCopo(copo300({ metaLucro: 0 }), INSUMOS, LOJA);
    expect(r.metaPropria).toBe(true);
    expect(r.metaLucro).toBe(0);
    perto(r.precoSugerido, r.piso <= 13.9 ? 13.9 : r.precoSugerido);
  });

  it("copo sem itens não quebra", () => {
    const r = calcularCopo(copo300({ itens: [] }), INSUMOS, LOJA);
    expect(r.custoIngredientes).toBe(0);
    expect(r.custoCopo).toBe(0);
    perto(r.custoTotal, 2.0);
    expect(r.cmvPct).toBe(0);
  });

  it("insumo órfão entra como custo zero e fica marcado", () => {
    const r = calcularCopo(
      copo300({ itens: [{ insumoId: "fantasma", quantidade: 10, tipo: "base" }] }),
      INSUMOS,
      LOJA
    );
    expect(r.itensBase[0].orfao).toBe(true);
    expect(r.custoBase).toBe(0);
  });

  it("ingrediente que não existe deixa a conta incompleta (sem preço confiável)", () => {
    const completo = calcularCopo(copo300(), INSUMOS, LOJA);
    expect(completo.incompleto).toBe(false);
    const r = calcularCopo(
      copo300({ itens: [...copo300().itens, { insumoId: "fantasma", quantidade: 30, tipo: "adicional_gratis" }] }),
      INSUMOS,
      LOJA
    );
    expect(r.incompleto).toBe(true);
  });

  it("copo incompleto fica fora da meta do mês", () => {
    const bom = calcularCopo(copo300(), INSUMOS, LOJA);
    const ruim = calcularCopo(
      copo300({ itens: [{ insumoId: "fantasma", quantidade: 10, tipo: "base" }] }),
      INSUMOS,
      LOJA
    );
    expect(resumoMeta([bom, ruim], 3000, 0).sobraMedia).toBe(resumoMeta([bom], 3000, 0).sobraMedia);
  });

  it("preço de venda atual gera a diferença do sugerido", () => {
    const r = calcularCopo(copo300({ precoVenda: 18 }), INSUMOS, LOJA);
    expect(r.precoVenda).toBe(18);
    perto(r.diferencaDoSugerido, 18 - 20.9);
    perto(r.sobraAtual, 18 * 0.7 - 9.2919);
  });

  it("preço de venda 0 conta como não informado", () => {
    const r = calcularCopo(copo300({ precoVenda: 0 }), INSUMOS, LOJA);
    expect(r.precoVenda).toBeNull();
    expect(r.diferencaDoSugerido).toBeNull();
  });
});

/* ------------------------------------------------------------------ *
 *  Meta mensal e desconto, fora do caminho felizes
 * ------------------------------------------------------------------ */

describe("resumoMeta", () => {
  const r = calcularCopo(copo300(), INSUMOS, LOJA);

  it("sem meta mensal não calcula", () => {
    const m = resumoMeta([r], null, 800);
    expect(m.possivel).toBe(false);
    expect(m.coposNecessarios).toBeNull();
    expect(m.coposPorDia).toBeNull();
  });

  it("meta zero não calcula", () => {
    expect(resumoMeta([r], 0, 800).possivel).toBe(false);
  });

  it("sem copos cadastrados não calcula", () => {
    const m = resumoMeta([], 3000, 800);
    expect(m.sobraMedia).toBe(0);
    expect(m.possivel).toBe(false);
  });

  it("usa a média simples das sobras", () => {
    const caro = calcularCopo(copo300({ id: "f2", metaLucro: 10 }), INSUMOS, LOJA);
    const m = resumoMeta([r, caro], 3000, 800);
    expect(m.sobraMedia).toBeCloseTo((r.sobra + caro.sobra) / 2, 6);
    expect(m.coposNecessarios).toBe(Math.ceil(3800 / (m.sobraMedia + r.fixoPorCopo)));
  });

  it("copo que dá prejuízo torna a meta impossível", () => {
    const prejuizo = calcularCopo(copo300(), INSUMOS, {
      ...LOJA,
      metaLucro: 5,
      gastoFixoMes: 100_000,
      coposMes: 1,
    });
    // Nem com a parte do aluguel o copo põe dinheiro no caixa -> impossível
    const m = resumoMeta([{ ...prejuizo, sobra: -prejuizo.fixoPorCopo - 1 }], 3000, 100_000);
    expect(m.possivel).toBe(false);
  });

  it("sem copos por mês, o gasto fixo entra inteiro na meta", () => {
    const semRateio = calcularCopo(copo300(), INSUMOS, { ...LOJA, coposMes: null });
    expect(resumoMeta([semRateio], 3000, 800).coposNecessarios).toBe(Math.ceil(3800 / semRateio.sobra));
  });
});

describe("lucro alto demais (2E)", () => {
  const com = (metaLucro: number) => calcularCopo(copo300(), INSUMOS, { ...LOJA, metaLucro });
  it("acima de 2x o custo pergunta; igual ou menos, não", () => {
    const custo = com(5).custoTotal;
    expect(com(50).lucroAlto).toBe(true);
    expect(com(custo * 2).lucroAlto).toBe(false);
    expect(com(5).lucroAlto).toBe(false);
  });
  it("o 'sim' vale para aquele valor; outro valor pergunta de novo", () => {
    const r = com(50);
    expect(perguntarLucro(r, [])).toBe(true);
    expect(perguntarLucro(r, [chaveLucro(50)])).toBe(false);
    expect(perguntarLucro(com(60), [chaveLucro(50)])).toBe(true);
    expect(perguntarLucro({ ...r, incompleto: true }, [])).toBe(false);
  });
});

describe("preço cobrado hoje (2E)", () => {
  const a = (precoVenda: number) => calcularCopo(copo300({ precoVenda }), INSUMOS, LOJA);
  it("compara com o ideal bruto, não com o arredondado", () => {
    const ideal = a(0).precoIdealBruto; // 20,42 -> sugerido 20,90
    expect(situacaoDoPreco(a(20.5))).toBe("cobre");
    expect(20.5).toBeGreaterThan(ideal);
    expect(20.5).toBeLessThan(a(0).precoSugerido);
  });
  it("abaixo, prejuízo e sem preço", () => {
    expect(situacaoDoPreco(a(18))).toBe("abaixo");
    expect(situacaoDoPreco(a(12))).toBe("prejuizo");
    expect(situacaoDoPreco(a(0))).toBe("sem_preco");
  });
});

describe("emCentavos", () => {
  it("meio centavo sobe, mesmo quando o float fica um fio abaixo", () => {
    expect(20.9 * 0.85).toBeLessThan(17.765); // o caso é real
    expect(emCentavos(20.9 * 0.85)).toBe(17.77);
    expect(emCentavos(1.005)).toBe(1.01);
    expect(emCentavos(12.54)).toBe(12.54);
    expect(emCentavos(-0.515)).toBe(-0.51); // Math.round sobe em direção a +∞
  });
});

describe("simularDesconto", () => {
  const r = calcularCopo(copo300(), INSUMOS, LOJA);

  it("limita o desconto a 0–50 %", () => {
    expect(simularDesconto(r, -10).descontoPct).toBe(0);
    expect(simularDesconto(r, 80).descontoPct).toBe(50);
  });

  it("acha o ponto de empate", () => {
    // no piso, a sobra é zero por definição
    const sobraNoPiso = sobraNoPreco(r, r.piso);
    expect(sobraNoPiso).toBeCloseTo(0, 6);
  });

  it("cmvNoPreco cresce quando o preço cai", () => {
    expect(cmvNoPreco(r, 20.9)).toBeCloseTo(r.cmvPct, 6);
    expect(cmvNoPreco(r, 15)).toBeGreaterThan(r.cmvPct);
    expect(cmvNoPreco(r, 0)).toBe(0);
  });
});
