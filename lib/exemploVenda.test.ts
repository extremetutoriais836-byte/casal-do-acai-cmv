import { describe, it, expect } from "vitest";
import { COPO_EXEMPLO, LINHAS_DEMO, PERDA_POR_COPO, TAXA_NO_PRECO } from "./exemploVenda";

/** A vitrine promete estes números; o motor tem de entregá-los. */
const tela = (n: number) => Number(n.toFixed(2));

describe("exemplo da página de venda", () => {
  it("usa a taxa do Plano Entrega do iFood, a mesma do app", () => {
    expect(COPO_EXEMPLO.taxa).toBe(26.2);
  });
  it("preço sugerido R$ 19,90 e sobra R$ 5,39", () => {
    expect(tela(COPO_EXEMPLO.precoSugerido)).toBe(19.9);
    expect(tela(COPO_EXEMPLO.sobra)).toBe(5.39);
  });
  it("as linhas da demonstração somam o custo total", () => {
    const soma = LINHAS_DEMO.reduce((a, l) => a + l.valor, 0);
    expect(soma).toBeCloseTo(COPO_EXEMPLO.custoTotal, 9);
    expect(tela(COPO_EXEMPLO.custoTotal)).toBe(9.29);
  });
  it("custo + taxa + sobra = preço", () => {
    expect(COPO_EXEMPLO.custoTotal + TAXA_NO_PRECO + COPO_EXEMPLO.sobra).toBeCloseTo(19.9, 9);
    expect(tela(TAXA_NO_PRECO)).toBe(5.21);
  });
  it("adicionais grátis custam R$ 3,42 e aluguel R$ 2,00 por copo", () => {
    expect(tela(COPO_EXEMPLO.custoAdicionais)).toBe(3.42);
    expect(tela(COPO_EXEMPLO.fixoPorCopo)).toBe(2);
  });
  it("vender a R$ 18,00 deixa R$ 1,40 a menos no bolso por copo", () => {
    expect(tela(PERDA_POR_COPO)).toBe(1.4);
  });
});
