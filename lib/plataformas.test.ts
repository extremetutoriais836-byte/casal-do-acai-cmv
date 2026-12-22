import { describe, expect, it } from "vitest";
import {
  PLATAFORMAS_PADRAO,
  acharPlano,
  nomeDaPlataforma,
  precoNoPlano,
  sobraEm100,
  taxaDoPlano,
  validarCatalogo,
} from "./plataformas";
import { arredondar90 } from "./calculo";

describe("catálogo de plataformas", () => {
  it("tem iFood, 99Food e Keeta, cada um com ao menos um plano", () => {
    const ids = PLATAFORMAS_PADRAO.map((p) => p.id);
    expect(ids).toEqual(["ifood", "99food", "keeta"]);
    for (const p of PLATAFORMAS_PADRAO) expect(p.planos.length).toBeGreaterThan(0);
  });

  it("ids de plano são únicos dentro de cada app", () => {
    for (const p of PLATAFORMAS_PADRAO) {
      const ids = p.planos.map((pl) => pl.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it("taxa do plano = comissão + pagamento online", () => {
    const basico = acharPlano(PLATAFORMAS_PADRAO, "ifood", "basico")!;
    expect(taxaDoPlano(basico)).toBeCloseTo(15.2, 6);
    const entrega = acharPlano(PLATAFORMAS_PADRAO, "ifood", "entrega")!;
    expect(taxaDoPlano(entrega)).toBeCloseTo(26.2, 6);
  });

  it("toda taxa fica entre 0 e 50 % (o limite da tela)", () => {
    for (const p of PLATAFORMAS_PADRAO)
      for (const pl of p.planos) {
        expect(taxaDoPlano(pl)).toBeGreaterThanOrEqual(0);
        expect(taxaDoPlano(pl)).toBeLessThanOrEqual(50);
      }
  });
});

describe("precoNoPlano", () => {
  it("segue a mesma conta do motor: (custo + meta) / fator, terminado em ,90", () => {
    // 10 + 4 = 14; 14 / 0,7 = 20 -> 20,90
    expect(precoNoPlano(10, 4, 30)).toBeCloseTo(20.9, 6);
    expect(precoNoPlano(10, 4, 15.2)).toBeCloseTo(arredondar90(14 / 0.848), 6);
  });

  it("taxa de 100 % não tem preço possível", () => {
    expect(Number.isNaN(precoNoPlano(10, 4, 100))).toBe(true);
  });

  it("plano mais barato nunca dá preço maior", () => {
    expect(precoNoPlano(12, 4, 12.1)).toBeLessThanOrEqual(precoNoPlano(12, 4, 26.2));
  });
});

describe("helpers", () => {
  it("sobraEm100", () => {
    expect(sobraEm100(15.2)).toBeCloseTo(84.8, 6);
  });

  it("conta antiga, sem plataforma, lê como iFood", () => {
    expect(nomeDaPlataforma(PLATAFORMAS_PADRAO, null)).toBe("iFood");
    expect(nomeDaPlataforma(PLATAFORMAS_PADRAO, "app-que-sumiu")).toBe("iFood");
    expect(nomeDaPlataforma(PLATAFORMAS_PADRAO, "keeta")).toBe("Keeta");
  });

  it("acharPlano devolve null para plano desconhecido ou taxa digitada", () => {
    expect(acharPlano(PLATAFORMAS_PADRAO, "99food", null)).toBeNull();
    expect(acharPlano(PLATAFORMAS_PADRAO, "99food", "nao-existe")).toBeNull();
  });
});

describe("validarCatalogo (config_app.plataformas)", () => {
  it("aceita catálogo bem formado e completa os opcionais", () => {
    const c = validarCatalogo([
      { id: "x", nome: "X", planos: [{ id: "a", nome: "A", comissaoPct: 10, pagamentoPct: 0 }] },
    ]);
    expect(c).not.toBeNull();
    expect(c![0].tabelaPublica).toBe(true);
    expect(c![0].planos[0].quemEntrega).toBe("loja");
    expect(c![0].planos[0].mensalidade).toBeNull();
  });

  it("recusa JSON quebrado em vez de derrubar a tela", () => {
    expect(validarCatalogo(null)).toBeNull();
    expect(validarCatalogo([])).toBeNull();
    expect(validarCatalogo([{ id: "x", nome: "X", planos: [] }])).toBeNull();
    expect(
      validarCatalogo([{ id: "x", nome: "X", planos: [{ id: "a", nome: "A", comissaoPct: "12" }] }])
    ).toBeNull();
  });
});
