import { describe, expect, it } from "vitest";
import {
  calcularCopo, contaDoCusto, textoAdicionais, type FichaCalc, type InsumoCalc, type ItemFichaCalc, type LojaCalc, type RegraCmv,
} from "./calculo";
import { paraInsumoCalc, type InsumoRow } from "./cardapio";

/** Regra 2 ao lado da regra 1 (Etapa 3A), com os números do plano. */

const g = (id: string, custoUnitario: number): InsumoCalc => ({ id, nome: id, custoUnitario, unidadeBase: "g" });
const un = (id: string, custoUnitario: number): InsumoCalc => ({ id, nome: id, custoUnitario, unidadeBase: "un", embalagem: true });
const INSUMOS = [
  g("acai", 98 / 10_000), g("leite", 27.5 / 1000), g("ninho", 221 / 2600), g("condensado", 9.5 / 395), g("banana", 15 / 1000),
  g("morango", 25 / 1000), g("granola", 14 / 1000), g("pacoca", 18 / 1000), un("copo", 1.2), un("colher", 83 / 500), un("saco", 0.2),
];
const base = (insumoId: string, quantidade: number): ItemFichaCalc => ({ insumoId, quantidade, tipo: "base" });
const adic = (insumoId: string, quantidade: number, quaseSempre = false): ItemFichaCalc => ({ insumoId, quantidade, tipo: "adicional_gratis", quaseSempre });

/** O copo de 500 ml do cardápio padrão: o cliente escolhe 3 de 6. */
const copo500 = (sempre: string[] = [], x: Partial<FichaCalc> = {}): FichaCalc => ({
  id: "f", nome: "Copo 500 ml", adicionaisGratisMax: 3,
  itens: [
    base("acai", 280), base("leite", 15), base("copo", 1), base("colher", 1), base("saco", 1),
    ...["ninho", "condensado", "banana", "morango", "granola"].map((i) => adic(i, 40, sempre.includes(i))),
    adic("pacoca", 25, sempre.includes("pacoca")),
  ],
  ...x,
});
const loja = (regraCmv: RegraCmv, x: Partial<LojaCalc> = {}): LojaCalc => ({
  modeloEntrega: "plataforma", taxaPlataforma: 30, taxaApp: 26.2, metaLucro: 4, regraCmv, folgaPct: 10, gastoFixoMes: 0,
  coposMes: null, metaMensal: null, ...x,
});
const calc = (f: FichaCalc, l = loja(2)) => calcularCopo(f, INSUMOS, l);

describe("o modelo de 500 ml do plano", () => {
  it("regra 1: 11,09 e R$ 20,90", () => {
    const r = calc(copo500(), loja(1));
    expect([r.custoCopo.toFixed(2), r.precoSugerido.toFixed(2), r.piorCaso]).toEqual(["11.09", "20.90", null]);
  });
  it("sem dizer a regra, vale a 1", () => {
    expect(calc(copo500(), { ...loja(1), regraCmv: undefined })).toEqual(calc(copo500(), loja(1)));
  });
  it("média simples: 8,87, R$ 17,90 e só 2,27 se pegar os mais caros", () => {
    const r = calc(copo500());
    expect([r.custoCopo.toFixed(2), r.precoSugerido.toFixed(2), r.piorCaso!.sobra.toFixed(2)]).toEqual(["8.87", "17.90", "2.27"]);
  });
  it("ninho quase sempre: 10,35, R$ 19,90 e 3,75 se pegar os mais caros", () => {
    const r = calc(copo500(["ninho"]));
    expect([r.custoCopo.toFixed(2), r.precoSugerido.toFixed(2), r.piorCaso!.sobra.toFixed(2)]).toEqual(["10.35", "19.90", "3.75"]);
    expect(r.piorCaso!.custoCopo.toFixed(2)).toBe("10.94");
  });
});

describe("folga: a mão pesada, só na comida em g ou ml", () => {
  const um = (i: InsumoCalc, q: number, l = loja(2)) =>
    calcularCopo({ id: "f", nome: "x", adicionaisGratisMax: 0, itens: [base(i.id, q)] }, [i], l).custoCopo;
  it("30 g de banana a R$ 11,10/kg: 0,3663", () => expect(um(g("b", 11.1 / 1000), 30)).toBeCloseTo(0.3663, 6));
  it("rendimento e folga não se somam em dobro: 0,3046", () => expect(um(g("b", 6 / 650), 30)).toBeCloseTo(0.3046, 4));
  it("copo de R$ 1,20 continua 1,20", () => expect(um(un("c", 1.2), 1)).toBeCloseTo(1.2, 9));
  it("item por unidade não leva folga, nem embalagem medida em gramas", () => {
    expect(um({ id: "u", nome: "u", custoUnitario: 0.5, unidadeBase: "un" }, 2)).toBeCloseTo(1, 9);
    expect(um({ ...g("e", 0.01), embalagem: true }, 10)).toBeCloseTo(0.1, 9);
  });
  it("na regra 1 a folga segue sobre tudo", () => expect(um(un("c", 1.2), 1, loja(1))).toBeCloseTo(1.32, 9));
  it("o cadastro diz o que é embalagem", () => {
    const linha = (nome: string, unidade_medida: string): InsumoRow => ({ id: nome, nome, unidade_medida, custo_por_unidade: 1, preco_pago: 1, quantidade_embalagem: 1, como_compra: null });
    expect([paraInsumoCalc(linha("Copo 300 ml + tampa", "un")), paraInsumoCalc(linha("Banana", "kg"))].map((i) => i.embalagem)).toEqual([true, false]);
  });
});

describe("adicionais: bordas", () => {
  const soAdicionais = (f: Partial<FichaCalc>, itens = [adic("ninho", 40), adic("morango", 40)]) =>
    calc({ id: "f", nome: "x", adicionaisGratisMax: 3, itens, ...f }, loja(2, { folgaPct: 0 }));
  const NINHO = 3.4, MORANGO = 1;
  it("máximo zero: nada; máximo maior que a lista: soma de todos", () => {
    expect(soAdicionais({ adicionaisGratisMax: 0 }).custoCopo).toBe(0);
    expect(soAdicionais({ adicionaisGratisMax: 9 }).custoCopo).toBeCloseTo(NINHO + MORANGO, 9);
  });
  it("sem adicional cadastrado não divide por zero", () => {
    const r = soAdicionais({}, [base("acai", 100)]);
    expect([r.custoCopo.toFixed(2), r.adicionaisContados, r.piorCaso!.custoCopo.toFixed(2)]).toEqual(["0.98", 0, "0.98"]);
  });
  it("quantos o cliente costuma pegar, inclusive com meio", () => {
    expect(soAdicionais({ adicionaisMediaQtd: 1 }).custoCopo).toBeCloseTo((NINHO + MORANGO) / 2, 9);
    expect(soAdicionais({ adicionaisMediaQtd: 1.5 }, [adic("ninho", 40, true), adic("morango", 40)]).custoCopo).toBeCloseTo(NINHO + 0.5 * MORANGO, 9);
    expect(soAdicionais({ adicionaisMediaQtd: 0 }).custoCopo).toBe(0);
    expect(soAdicionais({ adicionaisMediaQtd: 8 }).custoCopo).toBeCloseTo(NINHO + MORANGO, 9);
  });
  it("marcou mais do que cabe: divide as vagas entre os marcados", () => {
    const r = soAdicionais({ adicionaisGratisMax: 1 }, [adic("ninho", 40, true), adic("morango", 40, true)]);
    expect(r.custoCopo).toBeCloseTo((NINHO + MORANGO) / 2, 9);
  });
  it("pode repetir: o pior caso é N vezes o mais caro", () => {
    expect(soAdicionais({ adicionalRepete: true }).piorCaso!.custoCopo).toBeCloseTo(3 * NINHO, 9);
    expect(soAdicionais({}).piorCaso!.custoCopo).toBeCloseTo(NINHO + MORANGO, 9);
  });
  it("a estimativa nunca passa do pior caso", () => {
    const ids = ["ninho", "condensado", "banana", "morango", "granola", "pacoca"];
    for (let m = 0; m < 64; m++) {
      for (const max of [0, 1, 2, 3, 6, 9]) {
        for (const media of [null, 0, 1, 2.5]) {
          for (const adicionalRepete of [false, true]) {
            const r = calc(copo500(ids.filter((_, k) => m & (1 << k)), { adicionaisGratisMax: max, adicionaisMediaQtd: media, adicionalRepete }));
            expect(r.custoCopo).toBeLessThanOrEqual(r.piorCaso!.custoCopo + 1e-9);
            expect(r.folga).toBeGreaterThanOrEqual(-1e-9);
          }
        }
      }
    }
  });
});

describe("como aparece na tela", () => {
  it("o pior caso inclui gasto fixo e entrega, e fica negativo quando dá prejuízo", () => {
    const f = copo500(["pacoca"], { adicionaisMediaQtd: 1, metaLucro: 0 });
    const r = calc(f, loja(2, { gastoFixoMes: 800, coposMes: 400, entregaPorItem: 4 }));
    expect(r.piorCaso!.sobra).toBeCloseTo(r.precoSugerido * r.fator - r.piorCaso!.custoCopo - 2 - 4, 9);
    expect(r.piorCaso!.sobra).toBeLessThan(0);
  });
  it("a ficha técnica soma o custo exato", () => {
    const r = calc(copo500(["ninho"]));
    const c = contaDoCusto(r);
    expect([...c.base, c.adicionais, c.folga].reduce((a, v) => a + v, 0)).toBeCloseTo(10.35, 9);
  });
  it("em palavras", () => {
    expect(textoAdicionais(calc(copo500(), loja(1)))).toBe("até 3, contando os 3 mais caros");
    expect(textoAdicionais(calc(copo500()))).toBe("3 por copo, pela média");
    expect(textoAdicionais(calc(copo500(["ninho"], { adicionaisMediaQtd: 2.5 })))).toBe("2,5 por copo: o que quase todo mundo pega e a média dos outros");
    expect(textoAdicionais(calc(copo500(["ninho", "banana", "morango"])))).toBe("3 por copo, dos que quase todo mundo pega");
  });
});
