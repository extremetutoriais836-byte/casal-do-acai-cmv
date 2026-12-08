import { describe, it, expect } from "vitest";
import {
  bandeiraProvavel,
  cepValido,
  cvvValido,
  lerValidade,
  mascaraCartao,
  mascaraCep,
  mascaraValidade,
  numeroCartaoValido,
  problemaNoCartao,
} from "./cartao";

const AGORA = new Date("2026-12-08T12:00:00Z");

describe("cartão", () => {
  it("Luhn: aceita números de teste conhecidos e recusa um dígito trocado", () => {
    expect(numeroCartaoValido("4111 1111 1111 1111")).toBe(true);
    expect(numeroCartaoValido("5162306219378829")).toBe(true);
    expect(numeroCartaoValido("4111 1111 1111 1112")).toBe(false);
    expect(numeroCartaoValido("1234")).toBe(false);
  });

  it("máscaras", () => {
    expect(mascaraCartao("4111111111111111")).toBe("4111 1111 1111 1111");
    expect(mascaraCartao("378282246310005")).toBe("3782 822463 10005");
    expect(mascaraValidade("0527")).toBe("05/27");
    expect(mascaraValidade("05")).toBe("05");
    expect(mascaraCep("01310100")).toBe("01310-100");
  });

  it("validade: mês corrente vale, mês passado não", () => {
    expect(lerValidade("12/26", AGORA)).toEqual({ mes: "12", ano: "2026" });
    expect(lerValidade("5/2027", AGORA)).toEqual({ mes: "05", ano: "2027" });
    expect(lerValidade("11/26", AGORA)).toBeNull();
    expect(lerValidade("13/27", AGORA)).toBeNull();
    expect(lerValidade("1227", AGORA)).toBeNull();
  });

  it("cvv e cep", () => {
    expect(cvvValido("123")).toBe(true);
    expect(cvvValido("1234")).toBe(true);
    expect(cvvValido("12")).toBe(false);
    expect(cepValido("01310-100")).toBe(true);
    expect(cepValido("0131010")).toBe(false);
  });

  it("bandeira provável", () => {
    expect(bandeiraProvavel("4111")).toBe("Visa");
    expect(bandeiraProvavel("5162")).toBe("Mastercard");
    expect(bandeiraProvavel("3782")).toBe("Amex");
  });

  it("primeiro problema, em português", () => {
    const ok = { nome: "Maria Silva", numero: "4111 1111 1111 1111", validade: "05/27", cvv: "123" };
    expect(problemaNoCartao(ok, AGORA)).toBeNull();
    expect(problemaNoCartao({ ...ok, nome: "Maria" }, AGORA)?.campo).toBe("nome");
    expect(problemaNoCartao({ ...ok, numero: "4111 1111 1111 1112" }, AGORA)?.campo).toBe("numero");
    expect(problemaNoCartao({ ...ok, validade: "01/20" }, AGORA)?.campo).toBe("validade");
    expect(problemaNoCartao({ ...ok, cvv: "1" }, AGORA)?.campo).toBe("cvv");
  });
});
