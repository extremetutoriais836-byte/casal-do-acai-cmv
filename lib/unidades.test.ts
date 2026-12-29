import { describe, it, expect } from "vitest";
import { converter, custoDaPorcao, custoPorBase } from "./unidades";

const ok = (r: ReturnType<typeof converter>) => (r.ok ? r.valor : r.motivo);

describe("converter", () => {
  it("kg ↔ g e L ↔ ml sozinho", () => {
    expect(ok(converter(1.5, "kg", "g"))).toBe(1500);
    expect(ok(converter(40, "g", "kg"))).toBeCloseTo(0.04, 10);
    expect(ok(converter(2, "L", "ml"))).toBe(2000);
    expect(ok(converter(250, "ml", "L"))).toBe(0.25);
  });

  it("dúzia vira 12 unidades", () => {
    expect(ok(converter(2, "duzia", "un"))).toBe(24);
  });

  it("unidade, dúzia e caixa só viram peso com o peso informado", () => {
    expect(ok(converter(12, "un", "kg"))).toBe("precisa_peso");
    expect(ok(converter(1, "duzia", "g"))).toBe("precisa_peso");
    expect(ok(converter(1, "caixa", "kg"))).toBe("precisa_peso");
    expect(ok(converter(12, "un", "kg", { valor: 900, unidade: "g" }))).toBe(0.9);
  });

  it("litro só vira quilo com o peso: caixa de 10 L que pesou 8,5 kg", () => {
    expect(ok(converter(10, "L", "kg"))).toBe("precisa_peso");
    expect(ok(converter(10, "L", "kg", { valor: 8.5, unidade: "kg" }))).toBe(8.5);
  });

  it("pacote, caixa e bandeja viram unidades só dizendo quantas vêm", () => {
    expect(ok(converter(1, "pacote", "un"))).toBe("precisa_unidades");
    expect(ok(converter(1, "caixa", "un", { valor: 2, unidade: "kg" }))).toBe("precisa_unidades");
    expect(ok(converter(1, "pacote", "un", { valor: 50, unidade: "un" }))).toBe(50);
  });

  it("caixa ou garrafa vira litro só dizendo quanto vem", () => {
    expect(ok(converter(1, "caixa", "L"))).toBe("precisa_volume");
    expect(ok(converter(12, "un", "L", { valor: 6000, unidade: "ml" }))).toBe(6);
  });

  it("quantidade de unidades não serve de peso", () => {
    expect(ok(converter(1, "caixa", "kg", { valor: 50, unidade: "un" }))).toBe("precisa_peso");
  });

  it("o resto é erro, nunca zero", () => {
    expect(ok(converter(1, "kg", "L"))).toBe("incompativel");
    expect(ok(converter(1, "kg", "un"))).toBe("incompativel");
    expect(ok(converter(0, "kg", "g"))).toBe("invalido");
    expect(ok(converter(-1, "kg", "g"))).toBe("invalido");
  });
});

describe("custoPorBase e custoDaPorcao", () => {
  it("caixa de 10 L, R$ 110, pesa 8,5 kg -> R$ 12,94/kg", () => {
    const peso = converter(10, "L", "kg", { valor: 8.5, unidade: "kg" });
    if (!peso.ok) throw new Error("conversão");
    const c = custoPorBase(110, peso.valor, "kg")!;
    expect(c.por).toBe("kg");
    expect(c.valor).toBeCloseTo(12.94, 2);
  });

  it("12 bananas, R$ 9,99, 900 g -> R$ 11,10/kg; 30 g = R$ 0,333", () => {
    const c = custoPorBase(9.99, 900, "g")!;
    expect(c.por).toBe("kg");
    expect(c.valor).toBeCloseTo(11.1, 2);
    expect(custoDaPorcao(c, 30, "g")).toBeCloseTo(0.333, 3);
  });

  it("1 kg com casca por R$ 6 que rende 650 g -> R$ 9,23/kg", () => {
    expect(custoPorBase(6, 0.65, "kg")!.valor).toBeCloseTo(9.23, 2);
  });

  it("trocar kg por g não muda o custo", () => {
    expect(custoPorBase(98, 10, "kg")!.valor).toBeCloseTo(custoPorBase(98, 10000, "g")!.valor, 10);
  });

  it("preço ou quantidade inválida não dá custo", () => {
    expect(custoPorBase(0, 1, "kg")).toBeNull();
    expect(custoPorBase(10, 0, "kg")).toBeNull();
    expect(custoPorBase(null, 1, "kg")).toBeNull();
  });
});
