import { describe, it, expect } from "vitest";
import type { InsumoRow } from "./cardapio";
import { conferenciaDe, etapasFechadas, faltaParaConcluir, precoPorConferir } from "./conferencia";

const ins = (nome: string, extra: Partial<InsumoRow> = {}): InsumoRow => ({
  id: nome, nome, unidade_medida: "kg", preco_pago: 10, quantidade_embalagem: 1, custo_por_unidade: 10, como_compra: null, ...extra,
});
const exemplos = new Map([["granola", 14], ["colher", 83]]);
const granola = ins("Granola", { preco_pago: 14 });
const colher = ins("Colher", { preco_pago: 83, unidade_medida: "un", quantidade_embalagem: 500 });
const ok = { conferido_em: "2026-12-30T10:00:00Z" };

describe("conferência da etapa 1", () => {
  it("nada conferido: 0 de 2; trocar o preço ou confirmar conta", () => {
    expect(conferenciaDe([granola, colher], exemplos)).toMatchObject({ total: 2, conferidos: 0 });
    expect(precoPorConferir({ ...granola, preco_pago: 15 }, exemplos)).toBe(false);
    expect(precoPorConferir({ ...granola, ...ok }, exemplos)).toBe(false);
    const c = conferenciaDe([{ ...granola, ...ok }, colher], exemplos);
    expect(c.conferidos).toBe(1);
    expect(faltaParaConcluir(c)).toContain("1 ingrediente");
  });
  it("tudo conferido, com comida e embalagem: pode concluir", () => {
    expect(faltaParaConcluir(conferenciaDe([{ ...granola, ...ok }, { ...colher, ...ok }], exemplos))).toBeNull();
  });
  it("só comida ou só embalagem: diz o que falta", () => {
    expect(faltaParaConcluir(conferenciaDe([ins("Açaí")], exemplos))).toContain("Falta a embalagem");
    expect(faltaParaConcluir(conferenciaDe([ins("Copo 300 ml", { unidade_medida: "un" })], exemplos))).toContain("Falta a comida");
    expect(faltaParaConcluir(conferenciaDe([], exemplos))).toContain("Cadastre primeiro");
  });
  it("'não uso' sai da conta e não serve de comida nem de embalagem", () => {
    const c = conferenciaDe([ins("Açaí"), { ...colher, oculto: true }], exemplos);
    expect(c).toMatchObject({ total: 1, conferidos: 1, temEmbalagem: false });
  });
  it("ingrediente sem preço bloqueia, mesmo já confirmado", () => {
    const c = conferenciaDe([ins("Açaí", { preco_pago: 0, ...ok })], exemplos);
    expect(c.porConferir[0].bloqueado).toBe(true);
  });
});

describe("quem é trancado", () => {
  const desde = "2026-12-30T00:00:00Z";
  it("só conta nova que ainda não concluiu", () => {
    expect(etapasFechadas({ created_at: "2026-12-30T08:00:00Z", insumos_concluidos_em: null }, desde)).toBe(true);
    expect(etapasFechadas({ created_at: "2026-12-30T08:00:00Z", insumos_concluidos_em: desde }, desde)).toBe(false);
    expect(etapasFechadas({ created_at: "2026-12-01T08:00:00Z", insumos_concluidos_em: null }, desde)).toBe(false);
    expect(etapasFechadas({ created_at: "2026-12-30T08:00:00Z", insumos_concluidos_em: null }, null)).toBe(false);
  });
});
