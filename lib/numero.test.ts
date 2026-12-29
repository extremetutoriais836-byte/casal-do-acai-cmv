import { describe, it, expect } from "vitest";
import { lerNumeroBR, numeroParaCampo, textoNumero } from "./numero";

const valor = (t: string) => {
  const r = lerNumeroBR(t);
  return r.ok ? r.valor : r.motivo;
};

describe("lerNumeroBR", () => {
  it("aceita o que é claramente um número", () => {
    expect(valor("12")).toBe(12);
    expect(valor("12,5")).toBe(12.5);
    expect(valor(" 0,04 ")).toBe(0.04);
    expect(valor(",5")).toBe(0.5);
    expect(valor("1.234,56")).toBe(1234.56);
    expect(valor("1.234.567")).toBe(1234567);
    expect(valor("1.5")).toBe(1.5);
    expect(valor("10.25")).toBe(10.25);
    expect(valor("1234.5")).toBe(1234.5);
    expect(valor("R$ 20,00")).toBe(20);
    expect(valor("0")).toBe(0);
  });

  it("recusa o que o antigo aceitava em silêncio", () => {
    expect(valor("10kg")).toBe("texto");
    expect(valor("1,2,3")).toBe("texto");
    expect(valor("-5")).toBe("negativo");
    expect(valor("")).toBe("vazio");
    expect(valor("abc")).toBe("texto");
    expect(valor("12,")).toBe("texto");
    expect(valor("1.23.4")).toBe("texto");
    expect(valor("12.34,5.6")).toBe("texto");
  });

  it("1.500 é ambíguo: pergunta, com as duas leituras", () => {
    const r = lerNumeroBR("1.500");
    expect(r.ok).toBe(false);
    if (r.ok || r.motivo !== "ambiguo") throw new Error("devia ser ambíguo");
    expect(r.opcoes).toEqual([1.5, 1500]);
    expect(r.mensagem).toBe("“1.500” é 1,5 ou 1.500?");
    expect(valor("12.000")).toBe("ambiguo");
    expect(valor("123.456")).toBe("ambiguo");
  });

  it("a mensagem explica o erro em português", () => {
    const r = lerNumeroBR("10kg");
    expect(r.ok ? "" : r.mensagem).toBe("Use só números, como 12,50.");
  });

  it("número de volta para o campo", () => {
    expect(numeroParaCampo(1500)).toBe("1500");
    expect(numeroParaCampo(1.5)).toBe("1,5");
    expect(textoNumero(1500)).toBe("1.500");
  });
});
