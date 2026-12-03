import { describe, it, expect } from "vitest";
import {
  diasRestantes,
  estenderUmMes,
  precoDe,
  reduzirUmMes,
  somarMeses,
  temAcesso,
  tipoDaProximaCompra,
} from "./acesso";

const AGORA = new Date("2026-03-10T15:00:00Z");
const d = (s: string) => new Date(s);

describe("temAcesso", () => {
  const on = { ativa: true };
  it("cobrança desligada: todo mundo entra", () => {
    expect(temAcesso({ acesso: "pendente" }, { ativa: false }, AGORA)).toBe(true);
  });
  it("bloqueado nunca entra, nem com cobrança desligada", () => {
    expect(temAcesso({ acesso: "liberado", bloqueado: true }, { ativa: false }, AGORA)).toBe(false);
  });
  it("cortesia entra sem prazo", () => {
    expect(temAcesso({ acesso: "liberado" }, on, AGORA)).toBe(true);
  });
  it("assinante com validade no futuro entra", () => {
    expect(temAcesso({ acesso: "pendente", acesso_ate: "2026-04-10T15:00:00Z" }, on, AGORA)).toBe(true);
  });
  it("assinante vencido não entra", () => {
    expect(temAcesso({ acesso: "pendente", acesso_ate: "2026-03-10T14:59:59Z" }, on, AGORA)).toBe(false);
  });
  it("nunca pagou não entra", () => {
    expect(temAcesso({ acesso: "pendente", acesso_ate: null }, on, AGORA)).toBe(false);
  });
});

describe("somarMeses", () => {
  it("dia comum", () => expect(somarMeses(d("2026-03-10T15:00:00Z"), 1).toISOString()).toBe("2026-04-10T15:00:00.000Z"));
  it("31/01 + 1 = 28/02 (não pula para março)", () =>
    expect(somarMeses(d("2026-01-31T12:00:00Z"), 1).toISOString()).toBe("2026-02-28T12:00:00.000Z"));
  it("ano bissexto: 31/01/2028 + 1 = 29/02", () =>
    expect(somarMeses(d("2028-01-31T12:00:00Z"), 1).toISOString()).toBe("2028-02-29T12:00:00.000Z"));
  it("vira o ano", () => expect(somarMeses(d("2026-12-15T00:00:00Z"), 1).toISOString()).toBe("2027-01-15T00:00:00.000Z"));
  it("negativo", () => expect(somarMeses(d("2026-03-31T00:00:00Z"), -1).toISOString()).toBe("2026-02-28T00:00:00.000Z"));
});

describe("estenderUmMes", () => {
  it("primeira compra: 1 mês a partir de agora", () => {
    expect(estenderUmMes(null, AGORA).toISOString()).toBe("2026-04-10T15:00:00.000Z");
  });
  it("renovar ANTES de vencer soma ao vencimento — não perde dias", () => {
    expect(estenderUmMes("2026-03-20T15:00:00Z", AGORA).toISOString()).toBe("2026-04-20T15:00:00.000Z");
  });
  it("renovar DEPOIS de vencido conta de hoje", () => {
    expect(estenderUmMes("2026-02-01T00:00:00Z", AGORA).toISOString()).toBe("2026-04-10T15:00:00.000Z");
  });
});

describe("reduzirUmMes (estorno)", () => {
  it("tira o mês que o pagamento deu", () => {
    expect(reduzirUmMes("2026-05-10T15:00:00Z", AGORA).toISOString()).toBe("2026-04-10T15:00:00.000Z");
  });
  it("se cair no passado, acaba agora", () => {
    expect(reduzirUmMes("2026-03-25T15:00:00Z", AGORA).toISOString()).toBe(AGORA.toISOString());
  });
  it("sem validade, acaba agora", () => {
    expect(reduzirUmMes(null, AGORA).toISOString()).toBe(AGORA.toISOString());
  });
});

describe("diasRestantes", () => {
  it("conta para cima", () => expect(diasRestantes("2026-03-12T10:00:00Z", AGORA)).toBe(2));
  it("vencido é negativo", () => expect(diasRestantes("2026-03-08T15:00:00Z", AGORA)).toBe(-2));
  it("sem data, null", () => expect(diasRestantes(null, AGORA)).toBeNull());
});

describe("preço da próxima compra", () => {
  const c = { ativa: true, precoPrimeiroMes: 49.9, precoRenovacao: 19.9 };
  it("quem nunca pagou paga R$ 49,90", () => {
    expect(tipoDaProximaCompra(false)).toBe("primeira");
    expect(precoDe("primeira", c)).toBe(49.9);
  });
  it("quem já pagou renova por R$ 19,90", () => {
    expect(tipoDaProximaCompra(true)).toBe("renovacao");
    expect(precoDe("renovacao", c)).toBe(19.9);
  });
});
