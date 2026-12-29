import { describe, it, expect } from "vitest";
import { categoriaPeloNome, normalizarNome, unidadesSugeridas } from "./categorias";

describe("categoriaPeloNome", () => {
  it("ignora acento e caixa", () => {
    expect(normalizarNome("  AÇAÍ   Médio ")).toBe("acai medio");
    expect(categoriaPeloNome("AÇAÍ (polpa)")).toBe("gelado");
    expect(categoriaPeloNome("cupuaçu")).toBe("gelado");
  });

  it("embalagem vem antes de tudo", () => {
    expect(categoriaPeloNome("Copo de açaí 300 ml")).toBe("embalagem");
    expect(categoriaPeloNome("Tampa 500 ml")).toBe("embalagem");
    expect(categoriaPeloNome("Colher")).toBe("embalagem");
    expect(categoriaPeloNome("Saco kraft")).toBe("embalagem");
  });

  it("pote e saco só são embalagem quando o nome não tem comida", () => {
    expect(categoriaPeloNome("Creme de avelã pote 3 kg")).toBe("creme");
    expect(categoriaPeloNome("Granola saco 1 kg")).toBe("seco");
    expect(categoriaPeloNome("Sorvete pote 2 L")).toBe("gelado");
    expect(categoriaPeloNome("Pote 300 ml")).toBe("embalagem");
    expect(categoriaPeloNome("Saquinho kraft")).toBe("embalagem");
    expect(categoriaPeloNome("Sacola de papel")).toBe("embalagem");
  });

  it("leite condensado e leite em pó antes de leite", () => {
    expect(categoriaPeloNome("Leite condensado")).toBe("leite_condensado");
    expect(categoriaPeloNome("Leite em pó")).toBe("po");
    expect(categoriaPeloNome("Leite integral")).toBe("liquido");
    expect(categoriaPeloNome("Achocolatado")).toBe("po");
  });

  it("calda, sorvete e creme antes de fruta", () => {
    expect(categoriaPeloNome("Calda de morango")).toBe("cobertura");
    expect(categoriaPeloNome("Sorvete de morango")).toBe("gelado");
    expect(categoriaPeloNome("Creme de ninho")).toBe("creme");
    expect(categoriaPeloNome("Creme de avelã")).toBe("creme");
    expect(categoriaPeloNome("Morango")).toBe("fruta");
  });

  it("reconhece por começo de palavra", () => {
    expect(categoriaPeloNome("Uvas verdes")).toBe("fruta");
    expect(categoriaPeloNome("Luva descartável")).toBeNull();
    expect(categoriaPeloNome("Granola")).toBe("seco");
    expect(categoriaPeloNome("Paçoca")).toBe("seco");
    expect(categoriaPeloNome("Mussarela")).toBe("queijo");
  });

  it("não reconhecido fica sem categoria", () => {
    expect(categoriaPeloNome("Xyz especial")).toBeNull();
    expect(categoriaPeloNome("")).toBeNull();
    expect(unidadesSugeridas(null)).toBeNull();
  });

  it("marmita é embalagem só na açaiteria", () => {
    expect(categoriaPeloNome("Marmita 500 ml")).toBe("embalagem");
    expect(categoriaPeloNome("Marmita 500 ml", "marmitaria")).toBeNull();
  });

  it("sugere a unidade de custo e de ficha", () => {
    expect(unidadesSugeridas("fruta")).toEqual({ custo: "kg", ficha: "g" });
    expect(unidadesSugeridas("embalagem")).toEqual({ custo: "un", ficha: "un" });
    expect(unidadesSugeridas("liquido")).toEqual({ custo: "L", ficha: "ml" });
  });
});
