import { describe, expect, it } from "vitest";
import { calcularCopo, type LojaCalc } from "./calculo";
import type { Canal } from "./canais";
import { indexarCalc, paraFichaCalc, type FichaRow, type InsumoRow } from "./cardapio";
import { compararContas } from "./novaConta";
import { comoDesfazer, textoHistorico, type LinhaHistorico } from "./revisao";

const ins = (id: string, nome: string, preco: number, q: number, u: string): InsumoRow => ({
  id, nome, unidade_medida: u, preco_pago: preco, quantidade_embalagem: q, custo_por_unidade: preco / q, como_compra: null,
});
const INSUMOS = [
  ins("acai", "Açaí (polpa)", 98, 10, "kg"), ins("leite", "Leite em pó", 27.5, 1, "kg"), ins("ninho", "Creme de ninho", 221, 2.6, "kg"),
  ins("cond", "Leite condensado", 9.5, 395, "g"), ins("banana", "Banana", 15, 1, "kg"), ins("morango", "Morango", 25, 1, "kg"),
  ins("granola", "Granola", 14, 1, "kg"), ins("pacoca", "Paçoca", 18, 1, "kg"), ins("copo", "Copo 500 ml + tampa", 120, 100, "un"),
  ins("colher", "Colher", 83, 500, "un"), ins("saco", "Saco kraft", 1000, 5000, "un"),
];
type I = [string, number, "base" | "adicional_gratis", boolean?];
const BASE: I[] = [["acai", 0.28, "base"], ["leite", 0.015, "base"], ["copo", 1, "base"], ["colher", 1, "base"], ["saco", 1, "base"]];
const adic = (sempre: string[] = []): I[] =>
  ([["ninho", 0.04], ["cond", 40], ["banana", 0.04], ["morango", 0.04], ["granola", 0.04], ["pacoca", 0.025]] as [string, number][]).map(
    ([id, q]) => [id, q, "adicional_gratis", sempre.includes(id)]
  );
const ficha = (id: string, itens: I[], x: Partial<FichaRow> = {}): FichaRow => ({
  id, nome_prato: id, preco_venda: 0, tamanho_ml: 500, adicionais_gratis_max: 3, meta_lucro: null, ordem: 1, origem_template: null,
  itens: itens.map(([insumo_id, quantidade_utilizada, tipo, quase_sempre], k) => ({ id: `${id}${k}`, insumo_id, quantidade_utilizada, tipo, quase_sempre })), ...x,
});
const canal = (id: Canal["id"], taxa: number | null): Canal => ({ id, ativo: true, modelo: "plataforma", taxa, custoPorPedido: 0, itensPorPedido: 1, descontoPct: 0 });
const LOJA: LojaCalc = { modeloEntrega: "plataforma", taxaPlataforma: 30, metaLucro: 4, folgaPct: 10, gastoFixoMes: 0, coposMes: null, metaMensal: null };
const comparar = (fichas: FichaRow[], canais = [canal("ifood", 26.2), canal("balcao", 0)]) => {
  const insumoPorId = new Map(INSUMOS.map((i) => [i.id, i]));
  const calc = indexarCalc(INSUMOS);
  return compararContas({
    fichas, insumoPorId, canais,
    calcular: (f, regraCmv, c) => calcularCopo(paraFichaCalc(f, insumoPorId), calc, { ...LOJA, regraCmv, taxaApp: c.taxa }),
  });
};

describe("cada copo nas duas contas", () => {
  it("o modelo de 500 ml: 11,09 → 10,35 com o ninho marcado, 20,90 → 19,90", () => {
    const c = comparar([ficha("a", [...BASE, ...adic(["ninho"])])]).copos[0];
    expect([c.antes.custo.toFixed(2), c.nova.custo.toFixed(2)]).toEqual(["11.09", "10.35"]);
    expect([c.antes.precos[0].r!.precoSugerido.toFixed(2), c.nova.precos[0].r!.precoSugerido.toFixed(2)]).toEqual(["20.90", "19.90"]);
    expect(c.nova.precos[0].r!.piorCaso!.sobra.toFixed(2)).toBe("3.75");
    expect(c.antes.precos[0].r!.piorCaso).toBeNull();
    expect(c.mudaPreco).toBe(true);
  });
  it("sem adicional, só some a folga da embalagem", () => {
    const c = comparar([ficha("a", BASE)]);
    expect(c.diferencaMedia).toBeCloseTo(-0.1 * (1.2 + 83 / 500 + 0.2), 9);
    expect(c.copos[0].temAdicionais).toBe(false);
  });
  it("resumo conta só quem tem preço nos dois lados; com adicionais vem primeiro", () => {
    const c = comparar([ficha("simples", BASE), ficha("sem-embalagem", [["acai", 0.3, "base"]]), ficha("com", [...BASE, ...adic()]), ficha("vazio", [])]);
    expect(c.copos.map((x) => x.ficha.id)).toEqual(["com", "simples", "sem-embalagem"]);
    expect(c.comparaveis).toBe(2);
    expect(c.copos[2]).toMatchObject({ motivo: "sem_embalagem", antes: { precos: [] }, nova: { precos: [] } });
  });
  it("lucro que passa de 2× o custo novo pede confirmação, sem preço", () => {
    const c = comparar([ficha("a", [...BASE, ...adic()], { meta_lucro: 20 })]).copos[0];
    expect([c.antes.confirmarLucro, c.nova.confirmarLucro, c.nova.precos.length]).toEqual([false, true, 0]);
  });
});

describe("histórico da troca", () => {
  const h = (id: string, motivo: string, de: number, para: number, criado_em: string): LinhaHistorico => ({ id, motivo, antes: { regra: de }, depois: { regra: para }, criado_em });
  const ligou = h("1", "regra_cmv", 1, 2, "2026-12-30T10:00:00Z");
  const base = { insumos: [], fichas: [] };
  it("desfazer volta para a 1, só se ainda estiver na 2", () => {
    expect(comoDesfazer(ligou, [ligou], { ...base, regra: 2 })).toEqual({ funcao: "trocar_regra_cmv", args: { p_regra: 1 } });
    expect(comoDesfazer(ligou, [ligou], { ...base, regra: 1 })).toBeNull();
  });
  it("só a troca mais nova se desfaz", () => {
    const voltou = h("2", "desfazer", 2, 1, "2026-12-30T11:00:00Z");
    const deNovo = h("3", "regra_cmv", 1, 2, "2026-12-30T12:00:00Z");
    const todas = [deNovo, voltou, ligou];
    expect(todas.map((x) => comoDesfazer(x, todas, { ...base, regra: 2 }) !== null)).toEqual([true, false, false]);
    expect([textoHistorico(ligou, new Map()), textoHistorico(voltou, new Map())]).toEqual(["Nova conta do CMV ligada, na loja toda", "Voltou para a conta do CMV de antes"]);
  });
});
