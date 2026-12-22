import { describe, it, expect } from "vitest";
import { mesclarTaxas, nomePlataforma, PLATAFORMAS, TAXAS_PLATAFORMAS_PADRAO, textoTaxa } from "./plataformas";
import { calcularCopo, taxaEntrega, type LojaCalc } from "./calculo";

describe("apps de delivery", () => {
  it("três apps, cada um com o plano de entrega própria e o da plataforma", () => {
    expect(PLATAFORMAS.map((p) => p.nome)).toEqual(["iFood", "99Food", "Keeta"]);
    for (const p of PLATAFORMAS) expect(p.planos.map((x) => x.modelo)).toEqual(["propria", "plataforma"]);
  });

  it("taxas de referência = comissão + 3,2% do pagamento; Keeta não divulga", () => {
    expect(TAXAS_PLATAFORMAS_PADRAO.ifood).toEqual({ propria: 15.2, plataforma: 26.2 });
    expect(TAXAS_PLATAFORMAS_PADRAO["99food"]).toEqual({ propria: 14.1, plataforma: 12.1 });
    expect(TAXAS_PLATAFORMAS_PADRAO.keeta).toEqual({ propria: null, plataforma: null });
  });

  it("o admin troca um número sem perder os outros; lixo vira o padrão", () => {
    const t = mesclarTaxas({ ifood: { plataforma: "27,5" }, keeta: { propria: 18 }, "99food": { propria: "abc" } });
    expect(t.ifood).toEqual({ propria: 15.2, plataforma: 27.5 });
    expect(t.keeta).toEqual({ propria: 18, plataforma: null });
    expect(t["99food"].propria).toBe(14.1);
    expect(mesclarTaxas(null)).toEqual(TAXAS_PLATAFORMAS_PADRAO);
    expect(mesclarTaxas({ ifood: { propria: 99 } }).ifood.propria).toBe(15.2);
  });

  it("nome para as frases; sem escolha = iFood", () => {
    expect(nomePlataforma("99food")).toBe("99Food");
    expect(nomePlataforma(null)).toBe("iFood");
    expect(textoTaxa(26.2)).toBe("26,2 %");
  });
});

describe("taxa usada na conta", () => {
  const base: LojaCalc = {
    modeloEntrega: "plataforma",
    taxaPlataforma: 30,
    metaLucro: 5,
    folgaPct: 0,
    gastoFixoMes: 0,
    coposMes: null,
    metaMensal: null,
  };

  it("conta antiga (sem app escolhido) segue a regra de antes", () => {
    expect(taxaEntrega(base)).toBe(30);
    expect(taxaEntrega({ ...base, modeloEntrega: "propria" })).toBe(15.5);
  });

  it("com app escolhido, vale a taxa dele", () => {
    expect(taxaEntrega({ ...base, taxaApp: 12.1 })).toBe(12.1);
    expect(taxaEntrega({ ...base, modeloEntrega: "propria", taxaApp: 0 })).toBe(0);
  });

  it("taxa menor = preço sugerido menor para a mesma sobra", () => {
    const ficha = {
      id: "c",
      nome: "Copo",
      adicionaisGratisMax: 0,
      itens: [{ insumoId: "a", quantidade: 100, tipo: "base" as const }],
    };
    const insumos = [{ id: "a", nome: "Açaí", custoUnitario: 0.05, unidadeBase: "g" as const }];
    const ifood = calcularCopo(ficha, insumos, { ...base, taxaApp: 26.2 });
    const noventaENove = calcularCopo(ficha, insumos, { ...base, taxaApp: 12.1 });
    expect(noventaENove.precoSugerido).toBeLessThan(ifood.precoSugerido);
    expect(noventaENove.taxa).toBe(12.1);
  });
});
