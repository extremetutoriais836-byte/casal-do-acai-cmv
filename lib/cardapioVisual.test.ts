import { describe, expect, it } from "vitest";
import { calcularCopo, contaDaVenda, contaDoCusto, fecharCentavos, type LojaCalc } from "./calculo";
import { canaisDaLoja, emCadaCanal, entregaPorItem, type Canal } from "./canais";
import { indexarCalc, paraFichaCalc, type FichaRow, type InsumoRow } from "./cardapio";
import { montarCardapioVisual, tamanhoNoNome, temPreco } from "./cardapioVisual";
import { FAIXAS_INSUMO_PADRAO } from "./sanidade";
import { TAXAS_PLATAFORMAS_PADRAO } from "./plataformas";
import { csvDosPrecos, linkWhatsApp, textoDaLista, textoEmColunas } from "./precos";
import { brl } from "./format";

const ins = (id: string, nome: string, preco: number, q: number, u: string, x: Partial<InsumoRow> = {}): InsumoRow => ({
  id, nome, unidade_medida: u, preco_pago: preco, quantidade_embalagem: q, custo_por_unidade: preco / q, como_compra: null, ...x,
});
const INSUMOS = [
  ins("acai", "Açaí", 98, 10, "kg"),
  ins("ninho", "Creme de ninho", 85, 1, "kg"),
  ins("banana", "Banana", 11.1, 1, "kg"),
  ins("copo", "Copo 300 ml + tampa", 100, 100, "un"),
  ins("sem", "Granola", 0, 1, "kg"),
  ins("pacoca", "Paçoca", 18, 1, "kg"),
  ins("caro", "Leite em pó", 27.5, 1, "g"),
];
let n = 0;
const ficha = (id: string, itens: [string, number, ("base" | "adicional_gratis")?][], x: Partial<FichaRow> = {}): FichaRow => ({
  id, nome_prato: `Copo ${id}`, preco_venda: 0, tamanho_ml: null, adicionais_gratis_max: 2, meta_lucro: null, ordem: 1, origem_template: null,
  itens: itens.map(([insumo_id, quantidade_utilizada, tipo = "base"]) => ({ id: `i${n++}`, insumo_id, quantidade_utilizada, tipo })), ...x,
});
const BOM: [string, number, ("base" | "adicional_gratis")?][] = [
  ["acai", 0.333], ["copo", 1], ["ninho", 0.037, "adicional_gratis"], ["banana", 0.03, "adicional_gratis"],
];
const LOJA: LojaCalc = { modeloEntrega: "plataforma", taxaPlataforma: 30, metaLucro: 4, folgaPct: 10, gastoFixoMes: 800, coposMes: 333, metaMensal: null };
const CANAIS: Canal[] = canaisDaLoja(
  { plataforma: null, modelo_entrega: "plataforma", taxa_plataforma: 30, taxa_entrega: null, canais: [] },
  TAXAS_PLATAFORMAS_PADRAO
).map((c) => (c.id === "99food" ? { ...c, itensPorPedido: 2 } : c));

function montar(fichas: FichaRow[], x: Partial<Parameters<typeof montarCardapioVisual>[0]> = {}) {
  const insumoPorId = new Map(INSUMOS.map((i) => [i.id, i]));
  const calc = indexarCalc(INSUMOS);
  const em = (f: FichaRow) => (c: Canal) =>
    calcularCopo(paraFichaCalc(f, insumoPorId), calc, { ...LOJA, taxaApp: c.taxa, entregaPorItem: entregaPorItem(c) });
  return montarCardapioVisual({
    fichas, insumos: INSUMOS, insumoPorId, declarado: null, planejados: [], exemplos: new Map(), faixas: FAIXAS_INSUMO_PADRAO,
    calcular: (f) => ({ r: em(f)(CANAIS[0]), precos: emCadaCanal(CANAIS, em(f)) }), ...x,
  });
}
const estado = (f: FichaRow, x = {}) => montar([f], x).itens[0];

describe("em que pé está cada item", () => {
  it("completo: preço em cada canal ligado", () => {
    const i = estado(ficha("bom", BOM));
    expect(i.estado).toBe("certo");
    expect(i.precos.map((p) => p.canal.id)).toEqual(["ifood", "99food", "balcao"]);
  });
  it("cadastro incompleto fica SEM preço, com o motivo", () => {
    const casos: [FichaRow, string][] = [
      [ficha("vazio", []), "vazio"],
      [ficha("sumiu", [...BOM, ["nao-existe", 1]]), "ingrediente_sumiu"],
      [ficha("sem-embalagem", [["acai", 0.3]]), "sem_embalagem"],
      [ficha("sem-comida", [["copo", 1]]), "sem_comida"],
      [ficha("sem-preco", [...BOM, ["sem", 0.03]]), "bloqueio"],
    ];
    for (const [f, motivo] of casos) {
      const i = estado(f);
      expect([f.id, i.estado, i.motivo, i.precos.length, temPreco(i)]).toEqual([f.id, "incompleto", motivo, 0, false]);
    }
  });
  it("lucro acima de 2× o custo fica sem preço até confirmar", () => {
    expect(estado(ficha("alto", BOM, { meta_lucro: 50 }))).toMatchObject({ estado: "lucro", precos: [] });
    expect(estado(ficha("alto", BOM, { meta_lucro: 50, alertas_confirmados: ["lucro_alto|50"] })).estado).toBe("certo");
  });
  it("preço de exemplo tem preço, mas não conta como certo", () => {
    const c = montar([ficha("exemplo", [...BOM, ["pacoca", 0.02]])], { exemplos: new Map([["paçoca", 18], ["pacoca", 18]]) });
    expect(c.itens[0].estado).toBe("exemplo");
    expect(temPreco(c.itens[0])).toBe(true);
    expect(c.certos).toBe(0);
    expect(c.proximo?.href).toBe("/insumos");
  });
  it("alerta em aberto tem preço, mas não conta como certo", () => {
    const c = montar([ficha("alerta", [...BOM, ["caro", 10]]), ficha("bom", BOM)]);
    expect(c.itens.map((i) => i.estado)).toEqual(["revisar", "certo"]);
    expect(c.proximo?.href).toBe("/revisar");
  });
});

describe("4 de 10 itens com preço certo", () => {
  const planejados = [{ id: "p", nome: "Barca", ficha_id: null, descartado: false }];
  it("conta o que o lojista disse que tem", () => {
    const c = montar([ficha("a", BOM), ficha("b", BOM), ficha("c", [["acai", 0.3]])], { declarado: 10, planejados });
    expect([c.certos, c.total, c.planejados.length, c.semNome]).toEqual([2, 10, 1, 6]);
    expect(c.proximo).toEqual({ texto: "Terminar: Copo c", href: "/fichas?copo=c" });
  });
  it("quem não disse o número conta os que existem", () => {
    const c = montar([ficha("a", BOM)]);
    expect([c.certos, c.total, c.semNome, c.proximo]).toEqual([1, 1, 0, null]);
  });
});

describe("as barras somam o preço exato", () => {
  const cent = (v: number) => Math.round(v * 100);
  const soma = (v: number[]) => v.reduce((a, x) => a + cent(x), 0);
  it("em qualquer canal, custo e lucro", () => {
    for (let k = 1; k <= 60; k++) {
      const f = ficha("x", [["acai", 0.1 + k * 0.0037], ["copo", 1], ["ninho", 0.0131 * (k % 5), "adicional_gratis"], ["banana", 0.0297, "adicional_gratis"]], { meta_lucro: 3 + k * 0.07 });
      for (const { r } of estado(f).precos) {
        const venda = contaDaVenda(r!);
        expect(soma(venda.map((p) => p.valor))).toBe(cent(r!.precoSugerido));
        // O custo e a sobra são os mesmos do resto da tela.
        expect(brl(venda.find((p) => p.chave === "copo")!.valor)).toBe(brl(r!.custoCopo));
        expect(brl(venda.find((p) => p.chave === "sobra")!.valor)).toBe(brl(r!.sobra));
        const c = contaDoCusto(r!);
        expect(soma([...c.base, c.adicionais, c.folga])).toBe(cent(r!.custoCopo));
      }
    }
  });
  it("o centavo que falta vai para a parte escolhida", () => {
    expect(fecharCentavos([3.333, 3.333, 3.334], 10, 1)).toEqual([3.33, 3.34, 3.33]);
  });
});

describe("tela, impressão, WhatsApp e planilha dizem o mesmo preço", () => {
  const c = montar([ficha("a", BOM), ficha("sem-embalagem", [["acai", 0.3]]), ficha("b", [["acai", 0.5], ["copo", 1]])]);
  const itens = c.itens.filter(temPreco);
  const levar = CANAIS.filter((x) => x.ativo).map(({ id }) => ({ id, resultados: itens.map((i) => i.precos.find((p) => p.canal.id === id)!.r!) }));
  const nbsp = (s: string) => s.replace(/\u00a0/g, " ");
  it("coluna por canal, item incompleto de fora", () => {
    const linhas = textoEmColunas(levar).split("\n").map((l) => l.split("\t"));
    expect(linhas[0]).toEqual(["Item", "iFood", "99Food", "Balcão"]);
    expect(linhas.map((l) => l[0])).toEqual(["Item", "Copo a", "Copo b"]);
    const [cab, ...csv] = csvDosPrecos(levar).split("\r\n").map((l) => l.split(";"));
    const zap = decodeURIComponent(linkWhatsApp(textoDaLista(levar, "Loja")).split("text=")[1]);
    itens.forEach((i, k) =>
      i.precos.forEach(({ canal, r }, col) => {
        const preco = brl(r!.precoSugerido);
        expect(linhas[k + 1][col + 1]).toBe(preco);
        expect(csv[k][cab.indexOf(`preco_${canal.id}`)]).toBe(r!.precoSugerido.toFixed(2).replace(".", ","));
        expect(zap).toContain(`${i.ficha.nome_prato}: ${nbsp(preco)} `);
      })
    );
  });
});

it("tamanho pelo nome, para o desenho", () => {
  expect(["Copo de açaí 500 ml", "300ML", "Pote 1 litro", "Copo 1,5 L", "Barca", "Marmita 750g", "Copo 2 leites"].map(tamanhoNoNome)).toEqual([500, 300, 1000, 1500, null, null, null]);
});
