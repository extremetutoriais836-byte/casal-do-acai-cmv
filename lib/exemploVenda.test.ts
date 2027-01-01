import { describe, it, expect } from "vitest";
import { EXEMPLOS, type Ramo } from "./exemploVenda";
import { ancoraDoPreco, RAMOS, ramoDoSlug, textosVenda } from "./venda";
import { VOCABULARIOS } from "./vocabulario";

/** A vitrine promete estes números; o motor tem de entregá-los. */
const tela = (n: number) => Number(n.toFixed(2));

describe("exemplos da página de venda", () => {
  it.each([
    // ramo, ingredientes (= custo do cardápio modelo), preço, sobra, perda por venda, 1º vazamento
    ["hamburgueria", 11.04, 26.9, 5.71, 2.14, 1.4],
    ["marmitaria", 10.69, 25.9, 5.36, 2.14, 1.73],
    ["pizzaria", 16.2, 40.9, 10.36, 2.14, 2.6],
  ] as const)("%s: os números da vitrine", (ramo, base, preco, sobra, perda, vaza) => {
    const e = EXEMPLOS[ramo];
    expect([e.r.custoBase, e.r.precoSugerido, e.r.sobra, e.perdaPorItem, e.vazamento.valor].map(tela)).toEqual([base, preco, sobra, perda, vaza]);
  });
  it("açaí continua o mesmo: R$ 19,90, sobra R$ 5,39, adicionais R$ 3,42, chute custa R$ 1,40", () => {
    const e = EXEMPLOS.acaiteria;
    expect([e.r.precoSugerido, e.r.sobra, e.r.custoTotal, e.taxaNoPreco, e.vazamento.valor, e.perdaPorItem].map(tela)).toEqual([19.9, 5.39, 9.29, 5.21, 3.42, 1.4]);
  });
  it("usa a taxa do Plano Entrega do iFood; as linhas somam o custo; custo + taxa + sobra = preço", () => {
    for (const e of Object.values(EXEMPLOS)) {
      expect(e.r.taxa).toBe(26.2);
      expect(e.linhas.reduce((a, l) => a + l.valor, 0)).toBeCloseTo(e.r.custoTotal, 9);
      expect(e.r.custoTotal + e.taxaNoPreco + e.r.sobra).toBeCloseTo(e.r.precoSugerido, 9);
      expect(e.precoNoChute).toBeLessThan(e.r.precoSugerido);
    }
  });
});

describe("textos por ramo", () => {
  const tudo = (ramo: Ramo | null) => JSON.stringify({ ...textosVenda(ramo), vocab: 0, exemplo: { ...EXEMPLOS[ramo ?? "acaiteria"], r: 0 } });
  const ACAI = /a[çc]a[íi]/gi;
  it("página de um ramo só fala de açaí onde é verdade: os e-books e a lista do que tem cardápio pronto", () => {
    for (const ramo of ["hamburgueria", "marmitaria", "pizzaria"] as const) {
      const { bonusApoio, bonusLinha, perguntas, ...resto } = textosVenda(ramo);
      expect(bonusApoio + bonusLinha).toContain("exemplos de açaí");
      expect(perguntas.filter((q) => ACAI.test(q.p + q.r)).map((q) => q.p)).toEqual(["Vendo outra coisa. Serve para mim?"]);
      expect(JSON.stringify({ ...resto, vocab: 0, exemplo: 0 })).not.toMatch(/a[çc]a[íi]|\bcopos?\b|adicionais grátis/i);
    }
  });
  it("a de açaí mantém a chamada de sempre", () => {
    const x = textosVenda("acaiteria");
    expect(x.manchete).toBe("Descubra o preço certo de cada copo — e pare de vender no prejuízo.");
    expect(x.publico).toBe("Para quem vende açaí no iFood, 99Food e Keeta");
  });
  it("a geral fala com os quatro, e nenhuma deixa marca sobrando", () => {
    expect(textosVenda(null).publico).toBe("Para quem vende açaí, hambúrguer, marmita ou pizza no delivery");
    for (const r of [null, ...RAMOS.map((x) => x.ramo)]) expect(tudo(r)).not.toMatch(/\{[a-z]+(\||\})|undefined|NaN/);
  });
  it("endereços e cadastro já marcado", () => {
    expect(ramoDoSlug("pizza")).toBe("pizzaria");
    expect(ramoDoSlug("sushi")).toBeNull();
    for (const { ramo } of RAMOS) expect(textosVenda(ramo).cadastro).toBe(`/cadastro?vende=${ramo}`);
  });
  it("o preço comparado com o produto nunca diz 'menos' quando é igual", () => {
    const a = (v: number, r: Ramo) => ancoraDoPreco(v, EXEMPLOS[r], VOCABULARIOS[r]).replace(/\u00a0/g, " ");
    expect(a(19.9, "acaiteria")).toBe("o preço de 1 copo de açaí de 300 ml por mês");
    expect(a(19.9, "pizzaria")).toBe("menos que 1 pizza grande de mussarela por mês");
    expect(a(49.9, "marmitaria")).toBe("menos que 2 marmitas de R$ 25,90 por mês");
  });
});
