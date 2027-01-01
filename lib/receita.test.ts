import { describe, expect, it } from "vitest";
import { calcularCopo, contaDoCusto, custoPor100, type LojaCalc } from "./calculo";
import { custoUnitarioBase, indexarCalc, ligarCombos, paraFichaCalc, resolverReceitas, type FichaRow, type InsumoRow, type ItemReceita } from "./cardapio";
import { conferenciaDe, temBloqueio } from "./conferencia";
import { pendenciaDaFicha } from "./progresso";
import { impactoNosCopos, revisar } from "./revisao";

const ins = (id: string, unidade_medida: string, preco: number, x: Partial<InsumoRow> = {}): InsumoRow => ({
  id, nome: id, unidade_medida, preco_pago: preco, quantidade_embalagem: 1, custo_por_unidade: preco, como_compra: null, ...x,
});
// Farinha 800 g a R$ 5/kg + queijo 500 g a R$ 50/kg + 4 ovos a R$ 1 = R$ 33,00, rende 1.190 g.
const receita = (x: Partial<InsumoRow> = {}) => ins("massa", "kg", 1, { receita: true, quantidade_embalagem: 1.19, ...x });
const BASE = [ins("farinha", "kg", 5), ins("queijo", "kg", 50), ins("ovo", "un", 1), ins("caixa", "un", 2, { categoria: "embalagem" }), receita()];
const ITENS: ItemReceita[] = [
  { receita_id: "massa", insumo_id: "farinha", quantidade: 800, unidade: "g" },
  { receita_id: "massa", insumo_id: "queijo", quantidade: 500, unidade: "g" },
  { receita_id: "massa", insumo_id: "ovo", quantidade: 4, unidade: "un" },
];
const mapa = (l: InsumoRow[]) => new Map(l.map((i) => [i.id, i]));
const massa = (l: InsumoRow[]) => l.find((i) => i.id === "massa")!;
const LOJA: LojaCalc = { modeloEntrega: "plataforma", taxaPlataforma: 0, taxaApp: 0, metaLucro: 5, folgaPct: 10, gastoFixoMes: 0, coposMes: null, metaMensal: null };
const ficha = (id: string, itens: [string, number][], x: Partial<FichaRow> = {}): FichaRow => ({
  id, nome_prato: id, preco_venda: 0, tamanho_ml: null, adicionais_gratis_max: 0, meta_lucro: null, ordem: 1, origem_template: null,
  itens: itens.map(([insumo_id, quantidade_utilizada]) => ({ id: `${id}-${insumo_id}`, insumo_id, quantidade_utilizada, tipo: "base" })), ...x,
});
const custo = (f: FichaRow, l: InsumoRow[], loja: Partial<LojaCalc> = {}) => calcularCopo(paraFichaCalc(f, mapa(l)), indexarCalc(l), { ...LOJA, ...loja });

describe("receita feita na loja", () => {
  const insumos = resolverReceitas(BASE, ITENS);
  it("R$ 33,00 que rende 1.190 g = R$ 2,77 por 100 g", () => {
    expect(massa(insumos).preco_pago).toBeCloseTo(33, 9);
    expect(custoPor100(custoUnitarioBase(massa(insumos)), "g")).toBeCloseTo(2.77, 2);
  });
  it("vale o preço de agora, não o do dia em que foi salva", () => {
    const caro = resolverReceitas(BASE.map((i) => (i.id === "farinha" ? { ...i, custo_por_unidade: 10 } : i)), ITENS);
    expect(massa(caro).preco_pago).toBeCloseTo(37, 9);
  });
  it("na ficha é um ingrediente comum, com a folga uma vez só", () => {
    const r = custo(ficha("pizza", [["massa", 0.35], ["caixa", 1]]), insumos);
    expect(r.custoCopo).toBeCloseTo(((33 / 1.19) * 0.35 + 2) * 1.1, 6);
  });
  it("sem receita na loja, a lista volta intacta", () => {
    const l = BASE.slice(0, 4);
    expect(resolverReceitas(l, [])).toBe(l);
  });
  it.each([
    ["vazia", BASE, []],
    ["sumiu", BASE.slice(1), ITENS],
    ["medida", BASE.map((i) => (i.id === "farinha" ? { ...i, unidade_medida: "un" } : i)), ITENS],
    ["sem_preco", BASE.map((i) => (i.id === "farinha" ? { ...i, custo_por_unidade: 0 } : i)), ITENS],
    ["sumiu", [...BASE.slice(1), ins("farinha", "kg", 5, { receita: true })], ITENS],
  ] as const)("com problema (%s) trava a ficha em vez de dar custo baixo", (problema, l, itens) => {
    const x = resolverReceitas([...l], [...itens]);
    expect(massa(x).receita_problema).toBe(problema);
    expect(temBloqueio(massa(x))).toBe(true);
    expect(pendenciaDaFicha(ficha("pizza", [["massa", 0.35], ["caixa", 1]]), mapa(x), new Map())).toBe("bloqueio");
  });
  it("conta como comida, não pede conferência de preço e não vira pergunta em Revisar", () => {
    const c = conferenciaDe(insumos, new Map([["massa", 33]]));
    expect([c.total, c.porConferir.length, c.temComida]).toEqual([4, 0, true]);
    expect(revisar({ insumos, fichas: [], faixas: [{ categoria: "pao", por: "kg", min: 1, max: 2 }], exemplos: new Map() }).total).toBe(0);
  });
  it("farinha com preço de exemplo: a pizza do cardápio padrão ainda não está pronta", () => {
    const f = ficha("pizza", [["massa", 0.35], ["caixa", 1]], { origem_template: "x" });
    expect(pendenciaDaFicha(f, mapa(insumos), new Map([["farinha", 5]]))).toBe("precos_de_exemplo");
  });
  it("corrigir a farinha mostra o efeito na pizza que usa a massa", () => {
    const f = ficha("pizza", [["massa", 0.35], ["caixa", 1]]);
    const i = impactoNosCopos({ insumos, fichas: [f, ficha("outra", [["caixa", 1]])], loja: LOJA, insumoNovo: { ...BASE[0], preco_pago: 10 }, itensNovos: new Map() });
    expect(i.map((x) => x.nome)).toEqual(["pizza"]);
    expect(i[0].depois - i[0].antes).toBeCloseTo((4 / 1.19) * 0.35 * 1.1, 6);
  });
});

describe("pizza meio a meio", () => {
  const L = [ins("a", "un", 10), ins("b", "un", 16), ins("c", "un", 12), ins("caixa", "un", 2, { categoria: "embalagem" })];
  const sabores = ["a", "b", "c"].map((s) => ficha(s.toUpperCase(), [[s, 1], ["caixa", 1]]));
  const meio = (regra: "soma" | "mais_caro", x: Partial<FichaRow> = {}) =>
    ligarCombos([...sabores, ficha("meio", [], { regra_combo: regra, ...x })], ["A", "B", "C"].map((p) => ({ id: `m${p}`, ficha_tecnica_id: "meio", produto_id: p, quantidade: 1 })))[3];
  it("custa o sabor mais caro, e a lista mostra qual", () => {
    const r = custo(meio("mais_caro"), L);
    expect(r.custoCopo).toBeCloseTo(18 * 1.1, 6);
    expect(r.juntos.map((l) => [l.nome, l.contado])).toEqual([["A", false], ["B", true], ["C", false]]);
    const c = contaDoCusto(r);
    expect([...c.base, c.adicionais, c.folga].reduce((x, y) => x + y, 0)).toBeCloseTo(r.custoCopo, 2);
  });
  it("cobre qualquer mistura de duas metades", () => {
    const inteiras = sabores.map((s) => custo(s, L).custoCopo);
    for (const x of inteiras) for (const y of inteiras) expect(custo(meio("mais_caro"), L).custoCopo).toBeGreaterThanOrEqual((x + y) / 2 - 1e-9);
  });
  it("como combo, soma; na regra nova, o pior caso é o do sabor mais caro", () => {
    expect(custo(meio("soma"), L).custoCopo).toBeCloseTo((12 + 18 + 14) * 1.1, 6);
    expect(custo(meio("mais_caro"), L, { regraCmv: 2 }).piorCaso!.custoCopo).toBeCloseTo(18, 6);
  });
  it("um sabor sem conta deixa o meio a meio sem preço, mesmo não sendo o mais caro", () => {
    const f = meio("mais_caro");
    f.produtos!.push({ id: "x", produto_id: "x", quantidade: 1, ficha: null });
    expect(custo(f, L).incompleto).toBe(true);
    expect(pendenciaDaFicha(f, mapa(L), new Map())).toBe("item_incompleto");
  });
});
