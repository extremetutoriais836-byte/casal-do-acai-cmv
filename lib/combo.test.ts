import { describe, expect, it } from "vitest";
import { calcularCopo, contaDoCusto, type LojaCalc } from "./calculo";
import { indexarCalc, ligarCombos, paraFichaCalc, type FichaRow, type InsumoRow } from "./cardapio";
import { combosDuplicados } from "./duplicar";
import { pendenciaDaFicha } from "./progresso";
import { impactoNosCopos, revisar } from "./revisao";

const ins = (id: string, nome: string, unidade_medida: string, preco: number, categoria: string): InsumoRow => ({
  id, nome, unidade_medida, preco_pago: preco, quantidade_embalagem: 1, custo_por_unidade: preco, como_compra: null, categoria,
});
const INSUMOS = [
  ins("pao", "Pão", "un", 2, "pao"), ins("carne", "Carne", "kg", 40, "carne"), ins("cheddar", "Cheddar", "kg", 50, "queijo"), ins("bacon", "Bacon", "kg", 40, "carne"),
  ins("caixa", "Caixa", "un", 1, "embalagem"), ins("batata", "Batata", "kg", 20, "verdura"), ins("saquinho", "Saquinho", "un", 0.5, "embalagem"),
];
const porId = new Map(INSUMOS.map((i) => [i.id, i]));
let k = 0;
const ficha = (id: string, itens: [string, number, ("base" | "adicional_gratis")?][], x: Partial<FichaRow> = {}): FichaRow => ({
  id, nome_prato: id, preco_venda: 0, tamanho_ml: null, adicionais_gratis_max: 0, meta_lucro: null, ordem: 1, origem_template: null,
  itens: itens.map(([insumo_id, quantidade_utilizada, tipo = "base"]) => ({ id: `i${k++}`, insumo_id, quantidade_utilizada, tipo })), ...x,
});
// Lanche: 2 + 6 + 1 = 9, mais o adicional mais caro (30 g de cheddar = 1,50).
const LANCHE = ficha("lanche", [["pao", 1], ["carne", 0.15], ["caixa", 1], ["cheddar", 0.03, "adicional_gratis"], ["bacon", 0.01, "adicional_gratis"]], { adicionais_gratis_max: 1 });
const COMBO = ficha("combo", [["batata", 0.15], ["saquinho", 1]]); // 3 + 0,50
const linha = (ficha_tecnica_id: string, produto_id: string, quantidade = 1) => ({ id: `${ficha_tecnica_id}-${produto_id}`, ficha_tecnica_id, produto_id, quantidade });
const LOJA: LojaCalc = { modeloEntrega: "plataforma", taxaPlataforma: 0, taxaApp: 0, metaLucro: 5, folgaPct: 10, gastoFixoMes: 0, coposMes: null, metaMensal: null };
const calc = (f: FichaRow, loja: Partial<LojaCalc> = {}) => calcularCopo(paraFichaCalc(f, porId), indexarCalc(INSUMOS), { ...LOJA, ...loja });
const montar = (q = 1) => ligarCombos([LANCHE, COMBO], [linha("combo", "lanche", q)]);

describe("combo: o custo", () => {
  it("soma o custo do outro item, sem repetir a folga", () => {
    const r = calc(montar()[1]);
    expect(calc(LANCHE).custoCopo).toBeCloseTo(11.55, 6);
    expect(r.custoCopo).toBeCloseTo(3.5 * 1.1 + 11.55, 6);
    expect(r.folga).toBeCloseTo(0.35, 6);
    expect(r.itensBase.find((l) => l.combo)).toMatchObject({ nome: "lanche", quantidade: 1 });
    const c = contaDoCusto(r);
    expect([...c.base, c.adicionais, c.folga].reduce((a, b) => a + b, 0)).toBeCloseTo(r.custoCopo, 2);
  });
  it("dois lanches contam duas vezes; item encareceu, combo encarece", () => {
    expect(calc(montar(2)[1]).custoCopo).toBeCloseTo(3.85 + 23.1, 6);
    const caro = indexarCalc(INSUMOS.map((i) => (i.id === "carne" ? { ...i, custo_por_unidade: 50 } : i)));
    expect(calcularCopo(paraFichaCalc(montar()[1], porId), caro, LOJA).custoCopo).toBeCloseTo(3.85 + 13.2, 6);
  });
  it("regra nova: embalagem sem folga e o pior caso do lanche dentro do combo", () => {
    const lanche = calc({ ...LANCHE, adicionais_media_qtd: 0.5 }, { regraCmv: 2 });
    const combo = ligarCombos([{ ...LANCHE, adicionais_media_qtd: 0.5 }, COMBO], [linha("combo", "lanche")])[1];
    const r = calc(combo, { regraCmv: 2 });
    expect(r.custoCopo).toBeCloseTo(3 * 1.1 + 0.5 + lanche.custoCopo, 6);
    expect(r.piorCaso!.custoCopo).toBeCloseTo(3.8 + lanche.piorCaso!.custoCopo, 6);
    expect(r.piorCaso!.sobra).toBeLessThan(r.sobra);
  });
  it("gasto fixo entra uma vez só: o combo é uma venda", () => {
    expect(calc(montar()[1], { gastoFixoMes: 400, coposMes: 100 }).custoTotal).toBeCloseTo(15.4 + 4, 6);
  });
  it("item que sumiu, incompleto ou combo dentro de combo: conta incompleta, nunca custo baixo", () => {
    expect(calc(ligarCombos([COMBO], [linha("combo", "sumiu")])[0]).incompleto).toBe(true);
    const quebrado = ficha("q", [["naoexiste", 1]]);
    expect(calc(ligarCombos([quebrado, COMBO], [linha("combo", "q")])[1]).incompleto).toBe(true);
    const outro = ficha("outro", [["pao", 1]]);
    const t = ligarCombos([LANCHE, COMBO, outro], [linha("combo", "lanche"), linha("outro", "combo")]);
    expect(calc(t[2]).incompleto).toBe(true);
  });
  it("quem não é combo sai igual a antes", () => {
    expect(montar()[0]).toBe(LANCHE);
    expect(ligarCombos([LANCHE], [])[0]).toBe(LANCHE);
  });
});

describe("combo: cadastro", () => {
  const p = (f: FichaRow) => pendenciaDaFicha(f, porId, new Map());
  it("só itens juntos já é um combo montado; item pela metade segura o combo", () => {
    expect(p(ligarCombos([LANCHE, ficha("c", [])], [linha("c", "lanche")])[1])).toBeNull();
    expect(p(ficha("c", []))).toBe("vazio");
    expect(p(ligarCombos([ficha("v", []), COMBO], [linha("combo", "v")])[1])).toBe("item_incompleto");
    expect(p(ligarCombos([COMBO], [linha("combo", "sumiu")])[0])).toBe("item_incompleto");
  });
  it("item sem embalagem pode ir num combo que tem a dele", () => {
    const solto = ficha("s", [["carne", 0.1]]);
    expect(p(ligarCombos([solto, COMBO], [linha("combo", "s")])[1])).toBeNull();
    expect(p(ligarCombos([solto, ficha("c", [])], [linha("c", "s")])[1])).toBe("sem_embalagem");
  });
  it("a carne do lanche vale para o combo na conferência", () => {
    const r = (fichas: FichaRow[]) => revisar({ insumos: INSUMOS, fichas, faixas: [], exemplos: new Map(), nicho: "hamburgueria" }).copos.map((c) => c.ficha.id);
    expect(r([LANCHE, COMBO])).toEqual(["combo"]);
    expect(r(montar())).toEqual([]);
  });
  it("corrigir o ingrediente mostra o efeito no combo também", () => {
    const i = impactoNosCopos({ insumos: INSUMOS, fichas: montar(), loja: LOJA, insumoNovo: { ...porId.get("carne")!, preco_pago: 50 }, itensNovos: new Map() });
    expect(i.map((x) => [x.nome, Number((x.depois - x.antes).toFixed(2))])).toEqual([["lanche", 1.65], ["combo", 1.65]]);
  });
  it("duplicar leva os mesmos itens", () => {
    expect(combosDuplicados(montar(2)[1], "novo")).toEqual([{ ficha_tecnica_id: "novo", produto_id: "lanche", quantidade: 2 }]);
    expect(combosDuplicados(LANCHE, "novo")).toEqual([]);
  });
});
