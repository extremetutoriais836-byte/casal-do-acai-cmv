import { describe, it, expect } from "vitest";
import type { FichaRow, InsumoRow } from "./cardapio";
import { FAIXAS_INSUMO_PADRAO } from "./sanidade";
import { comoDesfazer, impactoNosCopos, revisar, textoHistorico, type LinhaHistorico } from "./revisao";
import type { LojaCalc } from "./calculo";

const t = (s: string) => s.replace(/\u00a0/g, " ");
const ins = (id: string, nome: string, preco: number, q: number, u: string, extra: Partial<InsumoRow> = {}): InsumoRow => ({
  id, nome, preco_pago: preco, quantidade_embalagem: q, unidade_medida: u, custo_por_unidade: preco / q, como_compra: null, ...extra,
});
const ficha = (id: string, ml: number | null, itens: [string, number][], extra: Partial<FichaRow> = {}): FichaRow => ({
  id, nome_prato: `Copo ${id}`, preco_venda: 0, tamanho_ml: ml, adicionais_gratis_max: 0, meta_lucro: null, ordem: 0, origem_template: null,
  itens: itens.map(([insumo_id, quantidade_utilizada]) => ({ id: `${id}-${insumo_id}`, insumo_id, quantidade_utilizada, tipo: "base" })), ...extra,
});
const acai = ins("acai", "Açaí", 98, 10, "kg");
const loja: LojaCalc = { modeloEntrega: "plataforma", taxaPlataforma: 30, metaLucro: 4, folgaPct: 0, gastoFixoMes: 0, coposMes: null, metaMensal: null };
const rev = (insumos: InsumoRow[], fichas: FichaRow[], exemplos = new Map<string, number>()) =>
  revisar({ insumos, fichas, faixas: FAIXAS_INSUMO_PADRAO, exemplos });

describe("revisar", () => {
  const bananaErrada = ins("b", "Banana", 9.99, 12, "g");

  it("cadastro certo: nada a revisar", () => {
    expect(rev([acai], [ficha("a", 300, [["acai", 0.16]])]).total).toBe(0);
  });

  it("12 g de banana por R$ 9,99 com 0,04 g no copo: um cartão, com os dois avisos e 40 g sugeridos", () => {
    const r = rev([acai, bananaErrada], [ficha("a", 500, [["acai", 0.28], ["b", 0.04]])]);
    expect(r.ingredientes).toHaveLength(1);
    const c = r.ingredientes[0];
    expect(c.alertas.map((a) => a.codigo)).toEqual(["custo_fora_da_faixa", "item_quase_zero"]);
    expect(c.noCopo).toEqual({ "a-b": 40 });
    // O preço certo só o lojista sabe: não há correção de um clique.
    expect(c.proposta).toBeNull();
    // A soma do copo está errada por causa do item: não pergunta duas vezes.
    expect(r.copos).toHaveLength(0);
  });

  it("só a quantidade errada: propõe a correção que resolve tudo", () => {
    const banana = ins("b", "Banana", 10, 1000, "g");
    const f = ficha("a", 500, [["acai", 0.28], ["b", 0.04]]);
    const c = rev([acai, banana], [f]).ingredientes[0];
    expect(c.proposta).toEqual({ dados: {}, itens: [{ id: "a-b", quantidade: 40 }] });
    const [i] = impactoNosCopos({ insumos: [acai, banana], fichas: [f], loja, itensNovos: new Map([["a-b", { quantidade: 40 }]]) });
    expect(i.depois - i.antes).toBeCloseTo(0.4 - 0.0004, 6);
  });

  it("'caixa 10 kg' com quantidade 1: propõe 10 kg", () => {
    const c = rev([ins("acai", "Açaí", 98, 1, "kg", { como_compra: "caixa 10 kg" })], []).ingredientes[0];
    expect(c.proposta).toEqual({ dados: { quantidade_embalagem: 10 }, itens: [] });
  });

  it("confirmado não volta; bloqueio não se confirma; oculto fica fora", () => {
    const c = rev([bananaErrada], []).ingredientes[0];
    expect(c.podeConfirmar).toBe(true);
    expect(rev([{ ...bananaErrada, alertas_confirmados: c.alertas.map((a) => a.chave) }], []).total).toBe(0);
    expect(rev([{ ...bananaErrada, oculto: true }], []).total).toBe(0);
    expect(rev([ins("x", "Granola", 0, 1, "kg")], []).ingredientes[0].podeConfirmar).toBe(false);
  });

  it("copo: soma fora do tamanho e sem açaí; 'está certo' vale", () => {
    const f = ficha("a", 700, [["acai", 0.1]]);
    const r = rev([acai], [f]);
    expect(r.copos[0].alertas.map((a) => a.codigo)).toEqual(["soma_fora_do_tamanho"]);
    expect(rev([acai], [{ ...f, alertas_confirmados: [r.copos[0].alertas[0].chave] }]).total).toBe(0);
  });
});

describe("troca do ingrediente de exemplo", () => {
  const exemplos = new Map([["banana", 15], ["açaí (polpa)", 98]]);
  const deExemplo = ins("b", "Banana", 15, 1, "kg");
  const prata = ins("bp", "Banana prata", 8, 1000, "g");
  it("oferece a troca, com a quantidade na unidade do novo", () => {
    const [x] = rev([acai, deExemplo, prata], [ficha("a", 300, [["acai", 0.16], ["b", 0.03]])], exemplos).trocas;
    expect([x.de.id, x.para.id, x.itens[0].quantidade]).toEqual(["b", "bp", 30]);
  });
  it("não oferece se o copo já tem o novo, se o exemplo foi confirmado, ou se a medida não converte", () => {
    const f = ficha("a", 300, [["acai", 0.16], ["b", 0.03]]);
    expect(rev([acai, deExemplo, prata], [ficha("a", 300, [["acai", 0.16], ["b", 0.03], ["bp", 30]])], exemplos).trocas).toHaveLength(0);
    expect(rev([acai, { ...deExemplo, conferido_em: "x" }, prata], [f], exemplos).trocas).toHaveLength(0);
    expect(rev([acai, deExemplo, { ...prata, unidade_medida: "un", quantidade_embalagem: 12 }], [f], exemplos).trocas).toHaveLength(0);
  });
  it("nome parecido de outra coisa não conta", () => {
    const chips = ins("c", "Bananada", 8, 1, "kg");
    expect(rev([acai, deExemplo, chips], [ficha("a", 300, [["acai", 0.16], ["b", 0.03]])], exemplos).trocas).toHaveLength(0);
  });
});

describe("desfazer", () => {
  const antes = ins("b", "Banana", 9.99, 12, "g");
  const depois = ins("b", "Banana", 9.99, 900, "g");
  const h: LinhaHistorico = {
    id: "h1", motivo: "edicao", criado_em: "2026-12-30T10:00:00Z",
    antes: { insumo: antes, itens: [{ id: "a-b", quantidade: 0.04 }] },
    depois: { insumo: depois, itens: [{ id: "a-b", quantidade: 40 }] },
  };
  const agora = { insumos: [depois], fichas: [ficha("a", 500, [["b", 40]])] };

  it("volta os valores exatos do ingrediente e dos copos", () => {
    const d = comoDesfazer(h, [h], agora);
    expect(d).toMatchObject({
      funcao: "corrigir_insumo",
      args: { p_insumo_id: "b", p_dados: { preco_pago: 9.99, quantidade_embalagem: 12, unidade_medida: "g", motivo: "desfazer" }, p_itens: [{ id: "a-b", quantidade: 0.04 }] },
    });
    expect(t(textoHistorico(h, new Map()))).toBe("Banana: R$ 832,50 o quilo → R$ 11,10 o quilo");
  });

  it("mudou só a quantidade: o histórico diz em quantos copos", () => {
    expect(textoHistorico({ ...h, antes: { ...h.antes, insumo: depois } }, new Map())).toBe("Banana: quantidade em 1 copo");
  });

  it("não oferece se algo mudou depois", () => {
    const novo = { ...h, id: "h2", criado_em: "2026-12-30T11:00:00Z" };
    expect(comoDesfazer(h, [novo, h], agora)).toBeNull();
    expect(comoDesfazer(h, [h], { ...agora, fichas: [ficha("a", 500, [["b", 50]])] })).toBeNull();
    expect(comoDesfazer(h, [h], { ...agora, insumos: [{ ...depois, preco_pago: 12 }] })).toBeNull();
    expect(comoDesfazer(h, [h], { ...agora, fichas: [...agora.fichas, ficha("z", 300, [["b", 30]])] })).toBeNull();
    expect(comoDesfazer({ ...h, motivo: "desfazer" }, [h], agora)).toBeNull();
  });

  it("troca volta no sentido contrário", () => {
    const x: LinhaHistorico = {
      id: "t", motivo: "troca", criado_em: "2026-12-30T10:00:00Z",
      antes: { troca: { de: "b", para: "bp" }, itens: [{ id: "a-bp", quantidade: 0.03 }] },
      depois: { troca: { de: "b", para: "bp" }, itens: [{ id: "a-bp", quantidade: 30 }] },
    };
    const d = comoDesfazer(x, [x], { insumos: [], fichas: [ficha("a", 300, [["bp", 30]])] });
    expect(d).toEqual({ funcao: "trocar_insumo", args: { p_de: "bp", p_para: "b", p_itens: [{ id: "a-bp", quantidade: 0.03 }], p_motivo: "desfazer" } });
  });
});
