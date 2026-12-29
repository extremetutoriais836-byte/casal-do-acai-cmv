import { describe, it, expect } from "vitest";
import {
  calcularProgresso, comoPerguntar, copoDoPlanejado, lerRascunho, limitarItens, pendenciaDaFicha, tamanhoDoNome, textoMontar,
  type ItemPlanejado,
} from "./progresso";
import type { FichaRow, InsumoRow } from "./cardapio";
import { papelDoInsumo } from "./papel";

const insumo = (id: string, nome: string, unidade = "kg", extra: Partial<InsumoRow> = {}): InsumoRow => ({
  id, nome, unidade_medida: unidade, preco_pago: 20, quantidade_embalagem: 1, custo_por_unidade: 20, como_compra: null, ...extra,
});
const INS = [insumo("acai", "Açaí"), insumo("copo", "Copo 300 ml", "un"), insumo("gratis", "Granola", "kg", { preco_pago: 0 })];
const porId = new Map(INS.map((i) => [i.id, i]));
const ficha = (id: string, itens: string[], extra: Partial<FichaRow> = {}): FichaRow => ({
  id, nome_prato: `Copo ${id}`, preco_venda: 0, tamanho_ml: null, adicionais_gratis_max: 0, meta_lucro: null, ordem: 0, origem_template: null,
  itens: itens.map((insumo_id, k) => ({ id: `${id}${k}`, insumo_id, quantidade_utilizada: 0.1, tipo: "base" })), ...extra,
});
const plano = (nome: string, extra: Partial<ItemPlanejado> = {}): ItemPlanejado => ({ id: nome, nome, ficha_id: null, descartado: false, ...extra });
const sem = new Map<string, number>();
const prog = (declarado: number, fichas: FichaRow[], planejados: ItemPlanejado[] = [], exemplos = sem) =>
  calcularProgresso({ declarado, fichas, insumoPorId: porId, planejados, exemplos });

describe("montado", () => {
  it("precisa de comida e embalagem; vazio ou só embalagem não conta", () => {
    expect(pendenciaDaFicha(ficha("a", ["acai", "copo"]), porId, sem)).toBeNull();
    expect(pendenciaDaFicha(ficha("a", []), porId, sem)).toBe("vazio");
    expect(pendenciaDaFicha(ficha("a", ["copo"]), porId, sem)).toBe("sem_comida");
    expect(pendenciaDaFicha(ficha("a", ["acai"]), porId, sem)).toBe("sem_embalagem");
  });
  it("ingrediente que sumiu ou sem preço não conta", () => {
    expect(pendenciaDaFicha(ficha("a", ["acai", "copo", "xx"]), porId, sem)).toBe("ingrediente_sumiu");
    expect(pendenciaDaFicha(ficha("a", ["acai", "copo", "gratis"]), porId, sem)).toBe("bloqueio");
  });
  it("copo do cardápio padrão só conta com o preço trocado ou confirmado", () => {
    const f = ficha("a", ["acai", "copo"], { origem_template: "Copo 300" });
    const ex = new Map([["açaí", 20]]);
    expect(pendenciaDaFicha(f, porId, ex)).toBe("precos_de_exemplo");
    expect(pendenciaDaFicha({ ...f, origem_template: null }, porId, ex)).toBeNull();
    const confirmado = new Map(porId).set("acai", insumo("acai", "Açaí", "kg", { conferido_em: "2026-12-30T00:00:00Z" }));
    expect(pendenciaDaFicha(f, confirmado, ex)).toBeNull();
    const trocado = new Map(porId).set("acai", insumo("acai", "Açaí", "kg", { preco_pago: 21 }));
    expect(pendenciaDaFicha(f, trocado, ex)).toBeNull();
  });
  it("pote por unidade é embalagem mesmo com nome de comida; a escolha do lojista vale", () => {
    expect(papelDoInsumo(insumo("p", "Pote para açaí 500 ml", "un"))).toBe("embalagem");
    expect(papelDoInsumo(insumo("p", "Creme de avelã pote 3 kg", "kg"))).toBe("comida");
    expect(papelDoInsumo(insumo("p", "Xyz", "kg"))).toBe("comida");
    expect(papelDoInsumo(insumo("p", "Xyz", "un"))).toBeNull();
    expect(papelDoInsumo(insumo("p", "Xyz", "un", { categoria: "embalagem" }))).toBe("embalagem");
  });
});

describe("quadro", () => {
  const sete = ["300 ml", "400 ml", "500 ml", "700 ml", "1 litro", "Barca", "Combo"].map((n) => plano(n));
  it("declarou 10, escolheu 7: 7 com nome, 3 sem nome, 0 de 10", () => {
    const p = prog(10, [], sete);
    expect([p.planejados.length, p.semNome, p.montados, p.total]).toEqual([7, 3, 0, 10]);
    expect(p.proximo).toMatchObject({ tipo: "planejado", texto: "Montar o copo de 300 ml" });
  });
  it("copo do mesmo tamanho cumpre o planejado, sem aparecer duas vezes", () => {
    const p = prog(10, [ficha("a", ["acai", "copo"], { tamanho_ml: 300 })], sete);
    expect([p.planejados.length, p.montados, p.total, p.semNome]).toEqual([6, 1, 10, 3]);
    expect(p.proximo?.texto).toBe("Montar o copo de 400 ml");
  });
  it("copo ligado conta; se for apagado, o item volta para a lista", () => {
    const ligado = [plano("Barca", { ficha_id: "a" })];
    expect(prog(1, [ficha("a", ["acai", "copo"])], ligado).planejados).toHaveLength(0);
    expect(prog(1, [], ligado).planejados).toHaveLength(1);
  });
  it("montou mais do que declarou: o total sobe, nunca 3 de 2", () => {
    const p = prog(2, ["a", "b", "c"].map((id) => ficha(id, ["acai", "copo"])));
    expect([p.montados, p.total, p.semNome, p.proximo]).toEqual([3, 3, 0, null]);
  });
  it("descartado sai da lista e vira vaga sem nome", () => {
    const p = prog(2, [], [plano("Barca", { descartado: true }), plano("Combo")]);
    expect([p.planejados.length, p.semNome]).toEqual([1, 1]);
  });
  it("primeiro termina o copo que já começou", () => {
    expect(prog(3, [ficha("a", ["acai"])], sete.slice(0, 1)).proximo).toMatchObject({ tipo: "ficha", id: "a" });
  });
});

describe("nomes", () => {
  it("lê tamanho só quando o nome é o tamanho", () => {
    expect(tamanhoDoNome("400 ml")).toBe(400);
    expect(tamanhoDoNome("1 litro")).toBe(1000);
    expect(tamanhoDoNome("Barca 1 litro")).toBeNull();
    expect(copoDoPlanejado("400 ml")).toEqual({ nome: "Copo de açaí 400 ml", tamanhoMl: 400 });
    expect(copoDoPlanejado("Barca")).toEqual({ nome: "Barca", tamanhoMl: null });
    expect(textoMontar("Barca")).toBe("Montar a barca");
  });
});

describe("quem vê a pergunta", () => {
  const r = (created_at: string, extra = {}) => ({ itens_cardapio: null, itens_cardapio_adiado_em: null, created_at, ...extra });
  const desde = "2026-12-30T00:00:00Z";
  it("conta nova na tela; antiga na faixa, uma vez; respondida, nunca", () => {
    expect(comoPerguntar(r("2026-12-30T10:00:00Z"), desde)).toBe("tela");
    expect(comoPerguntar(r("2026-12-01T10:00:00Z"), desde)).toBe("faixa");
    expect(comoPerguntar(r("2026-12-01T10:00:00Z", { itens_cardapio_adiado_em: desde }), desde)).toBeNull();
    expect(comoPerguntar(r("2026-12-30T10:00:00Z", { itens_cardapio: 3 }), desde)).toBeNull();
    expect(comoPerguntar(r("2026-12-30T10:00:00Z"), null)).toBe("faixa");
  });
});

describe("rascunho", () => {
  it("volta como estava; lixo vira começo", () => {
    expect(lerRascunho('{"numero":10,"nomes":["300 ml"]}')).toEqual({ numero: 10, nomes: ["300 ml"] });
    expect(lerRascunho('{"numero":1,"nomes":["a","b"]}').numero).toBe(2);
    for (const t of [null, "", "x", "[]", '{"numero":"abc"}']) expect(lerRascunho(t)).toEqual({ numero: 1, nomes: [] });
  });
  it("de 1 a 300, nunca abaixo do que já escolheu", () => {
    expect([limitarItens(0), limitarItens(999), limitarItens(2, 5), limitarItens(NaN)]).toEqual([1, 300, 5, 1]);
  });
});
