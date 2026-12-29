import { describe, it, expect } from "vitest";
import { diasValidos, normalizarCodigo, situacaoDoLink, sugerirCodigo } from "./convite";

const AGORA = new Date("2026-03-10T15:00:00Z");
const base = { ativo: true, limite_usos: null, expira_em: null };

describe("código do link", () => {
  it("aceita só minúscula, número e hífen", () => {
    expect(normalizarCodigo(" Clientes-Locus ")).toBe("clientes-locus");
    for (const ruim of ["a", "-abc", "abc-", "a b", "a/b", "ação", "../x", "", null, 3]) {
      expect(normalizarCodigo(ruim)).toBeNull();
    }
  });
  it("sugere um código válido a partir do nome", () => {
    expect(sugerirCodigo("Clientes da Gestão — Janeiro!")).toBe("clientes-da-gestao-janeiro");
    const longo = sugerirCodigo("palavra ".repeat(20));
    expect(normalizarCodigo(longo)).toBe(longo);
  });
});

describe("situação do link", () => {
  it("vale, desativado, vencido, esgotado", () => {
    expect(situacaoDoLink(base, 999, AGORA)).toBe("valendo");
    expect(situacaoDoLink({ ...base, ativo: false }, 0, AGORA)).toBe("desativado");
    expect(situacaoDoLink({ ...base, expira_em: "2026-03-10T14:59:59Z" }, 0, AGORA)).toBe("expirado");
    expect(situacaoDoLink({ ...base, limite_usos: 2 }, 1, AGORA)).toBe("valendo");
    expect(situacaoDoLink({ ...base, limite_usos: 2 }, 2, AGORA)).toBe("esgotado");
  });
  it("dias: inteiro de 1 a 90", () => {
    expect(diasValidos(30)).toBe(30);
    for (const ruim of [0, 91, 1.5, "30", null]) expect(diasValidos(ruim)).toBeNull();
  });
});
