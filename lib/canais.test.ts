import { describe, expect, it } from "vitest";
import {
  canaisDaLoja, canalPrincipal, emCadaCanal, entregaPorItem, faltaEntrega, gravarCanal, noCanal, recusaDesligar, trocarModelo,
  type Canal, type LinhaCanal, type LojaAntiga,
} from "./canais";
import { calcularCopo, divisaoDoPreco, simularDesconto, taxaEntrega, type LojaCalc } from "./calculo";
import { TAXAS_PLATAFORMAS_PADRAO as TAXAS } from "./plataformas";

const LOJA: LojaCalc = {
  modeloEntrega: "plataforma", taxaPlataforma: 30, metaLucro: 4, folgaPct: 0, gastoFixoMes: 0, coposMes: null, metaMensal: null,
};
const copo = (custo: number, c: Canal, metaLucro = 4) =>
  calcularCopo(
    { id: "f", nome: "Copo", adicionaisGratisMax: 0, itens: [{ insumoId: "i", quantidade: 1, tipo: "base" }] },
    [{ id: "i", nome: "Tudo", custoUnitario: custo, unidadeBase: "un" }],
    { ...LOJA, metaLucro, taxaApp: c.taxa, entregaPorItem: entregaPorItem(c) }
  );
const NOVA: LojaAntiga = { plataforma: null, modelo_entrega: "plataforma", taxa_plataforma: 30, taxa_entrega: null, canais: [] };
const nova = () => canaisDaLoja(NOVA, TAXAS);
const pegar = (l: Canal[], id: Canal["id"]) => l.find((c) => c.id === id)!;
const linha = (canal: Canal["id"], x: Partial<LinhaCanal> = {}): LinhaCanal => ({
  canal, ativo: true, modelo: canal === "balcao" ? null : "plataforma", taxa_pct: 0, custo_por_pedido: 0, itens_por_pedido: 1, desconto_pct: 0, ...x,
});

describe("preço por canal: os números do plano", () => {
  const c = nova();
  const noventa = (itensPorPedido: number) => ({ ...pegar(c, "99food"), itensPorPedido });

  it("custo 10,98 e lucro 4: iFood 20,90 e balcão 15,90", () => {
    expect(copo(10.98, pegar(c, "ifood")).precoSugerido).toBeCloseTo(20.9, 6);
    expect(copo(10.98, pegar(c, "balcao")).precoSugerido).toBeCloseTo(15.9, 6);
  });
  it("99Food com a 99 entregando: 1 item 26,90, 2 itens 21,90", () => {
    expect(copo(10.98, noventa(1)).precoSugerido).toBeCloseTo(26.9, 6);
    expect(copo(10.98, noventa(2)).precoSugerido).toBeCloseTo(21.9, 6);
  });
  it("custo 11,09: sobra 4,33 no iFood, 4,79 no 99Food com 2 itens e 4,81 no balcão", () => {
    const r = [pegar(c, "ifood"), noventa(2), pegar(c, "balcao")].map((x) => copo(11.09, x));
    expect(r.map((x) => x.precoSugerido.toFixed(2))).toEqual(["20.90", "22.90", "15.90"]);
    expect(r.map((x) => x.sobra.toFixed(2))).toEqual(["4.33", "4.79", "4.81"]);
  });
  it("a entrega entra no piso, no desconto e na divisão do preço, que soma o preço exato", () => {
    const r = copo(11.09, noventa(2));
    expect(r.piso * r.fator).toBeCloseTo(11.09 + 4.25, 6);
    expect(simularDesconto(r, 0).sobra).toBeCloseTo(r.sobra, 6);
    const d = divisaoDoPreco(r);
    expect(d.copo + d.loja + d.app + d.voce).toBeCloseTo(r.precoSugerido, 6);
  });
  it("maquininha no balcão entra como taxa", () => {
    expect(copo(10.98, { ...pegar(c, "balcao"), taxa: 5 }).precoSugerido).toBeCloseTo(15.9, 6);
    expect(copo(10.98, { ...pegar(c, "balcao"), taxa: 10 }).precoSugerido).toBeCloseTo(16.9, 6);
  });
});

describe("conta nova", () => {
  it("começa com iFood, 99Food e balcão ligados", () => {
    expect(nova().filter((c) => c.ativo).map((c) => c.id)).toEqual(["ifood", "99food", "balcao"]);
    expect(pegar(nova(), "ifood").taxa).toBe(26.2);
    expect(pegar(nova(), "99food")).toMatchObject({ taxa: 12.1, custoPorPedido: 8.5, itensPorPedido: 1 });
  });
  it("o principal é o iFood", () => expect(canalPrincipal(nova()).id).toBe("ifood"));
});

describe("conta antiga: o preço não muda um centavo", () => {
  const casos: [string, Omit<LojaAntiga, "canais">][] = [
    ["sem app, 30 %", { plataforma: null, modelo_entrega: "plataforma", taxa_plataforma: 30, taxa_entrega: null }],
    ["sem app, 28 %", { plataforma: null, modelo_entrega: "plataforma", taxa_plataforma: 28, taxa_entrega: null }],
    ["sem app, entrega própria", { plataforma: null, modelo_entrega: "propria", taxa_plataforma: 40, taxa_entrega: null }],
    ["iFood 26,2 %", { plataforma: "ifood", modelo_entrega: "plataforma", taxa_plataforma: 30, taxa_entrega: 26.2 }],
    ["99Food com a 99", { plataforma: "99food", modelo_entrega: "plataforma", taxa_plataforma: 30, taxa_entrega: 12.1 }],
    ["Keeta sem taxa", { plataforma: "keeta", modelo_entrega: "plataforma", taxa_plataforma: 30, taxa_entrega: null }],
  ];
  for (const [nome, r] of casos) {
    const antes = taxaEntrega({ modeloEntrega: r.modelo_entrega, taxaPlataforma: r.taxa_plataforma, taxaApp: r.taxa_entrega });
    // Como a migração preenche a tabela.
    const migrada = [linha(r.plataforma ?? "ifood", { taxa_pct: antes, modelo: r.modelo_entrega }), linha("balcao")];
    // Leitura que falhou (null) e, para quem escolheu app, conta sem linha ainda.
    for (const canais of [migrada, null, ...(r.plataforma ? [[]] : [])]) {
      it(`${nome} (${canais === null ? "leitura falhou" : `${canais.length} linhas`})`, () => {
        const lista = canaisDaLoja({ ...r, canais }, TAXAS);
        const p = canalPrincipal(lista);
        expect(p.id).toBe(r.plataforma ?? "ifood");
        for (const custo of [4.37, 9.29, 11.09, 12.69]) {
          const novo = copo(custo, p);
          const velho = calcularCopo(
            { id: "f", nome: "Copo", adicionaisGratisMax: 0, itens: [{ insumoId: "i", quantidade: 1, tipo: "base" }] },
            [{ id: "i", nome: "Tudo", custoUnitario: custo, unidadeBase: "un" }],
            { ...LOJA, modeloEntrega: r.modelo_entrega, taxaPlataforma: r.taxa_plataforma, taxaApp: r.taxa_entrega }
          );
          expect(novo).toEqual(velho);
        }
        if (r.plataforma !== "99food") expect(pegar(lista, "99food").ativo).toBe(false);
      });
    }
  }
  it("99Food antigo com entrega da 99 avisa que falta o custo da entrega", () => {
    const lista = canaisDaLoja({ ...casos[4][1], canais: [linha("99food", { taxa_pct: 12.1 }), linha("balcao")] }, TAXAS);
    expect(faltaEntrega(pegar(lista, "99food"))).toBe(true);
    expect(nova().some(faltaEntrega)).toBe(false);
  });
});

describe("Keeta sem taxa", () => {
  const c = nova().map((x) => (x.id === "keeta" ? { ...x, ativo: true } : x));
  it("não tem preço", () => {
    expect(emCadaCanal(c, (x) => copo(10, x)).map((x) => [x.canal.id, x.r === null])).toEqual([
      ["ifood", false], ["99food", false], ["keeta", true], ["balcao", false],
    ]);
  });
  it("nunca é o canal principal", () => {
    expect(canalPrincipal(c.map((x) => ({ ...x, ativo: x.id === "keeta" || x.id === "balcao" }))).id).toBe("balcao");
  });
  it("trocar quem entrega mantém a taxa digitada", () => {
    expect(trocarModelo({ ...pegar(c, "keeta"), taxa: 21 }, "propria", TAXAS).taxa).toBe(21);
  });
});

describe("ligar e desligar", () => {
  const so = (...ids: string[]) => nova().map((c) => ({ ...c, ativo: ids.includes(c.id) }));
  it("pelo menos um lugar fica ligado", () => {
    expect(recusaDesligar(so("ifood"), "ifood")).toBe("ultimo");
    expect(recusaDesligar(so("ifood", "balcao"), "ifood")).toBeNull();
  });
  it("não deixa só a Keeta sem taxa", () => expect(recusaDesligar(so("ifood", "keeta"), "ifood")).toBe("sem_taxa"));
});

describe("99Food: quem entrega", () => {
  it("entrega própria zera o custo da 99; voltar traz o padrão", () => {
    const eu = trocarModelo(pegar(nova(), "99food"), "propria", TAXAS);
    expect(eu).toMatchObject({ taxa: 14.1, custoPorPedido: 0 });
    expect(trocarModelo(eu, "plataforma", TAXAS)).toMatchObject({ taxa: 12.1, custoPorPedido: 8.5 });
  });
});

describe("gravar", () => {
  function banco() {
    const feito: { tabela: string; dados: unknown }[] = [];
    const client = {
      from: (tabela: string) => ({
        upsert: async (dados: unknown) => (feito.push({ tabela, dados }), { error: null }),
        update: (dados: unknown) => ({ eq: async () => (feito.push({ tabela, dados }), { error: null }) }),
      }),
    };
    return { feito, client: client as never };
  }
  it("na primeira vez grava os quatro e espelha o app principal", async () => {
    const { feito, client } = banco();
    await gravarCanal(client, "loja", nova(), { ...pegar(nova(), "99food"), itensPorPedido: 2 }, true);
    expect(feito[0].dados).toHaveLength(4);
    expect(feito[1]).toEqual({ tabela: "restaurantes", dados: { plataforma: "ifood", modelo_entrega: "plataforma", taxa_entrega: 26.2 } });
  });
  it("mexer no balcão ou no 99Food não confirma a taxa antiga do iFood", async () => {
    for (const c of [{ ...pegar(nova(), "99food"), ativo: true }, { ...pegar(nova(), "balcao"), ativo: false }]) {
      const { feito, client } = banco();
      await gravarCanal(client, "loja", nova(), c, false);
      expect(feito.map((f) => f.tabela)).toEqual(["canais_venda"]);
      expect(feito[0].dados).toHaveLength(1);
    }
  });
  it("desligar o iFood passa o espelho para o 99Food", async () => {
    const { feito, client } = banco();
    await gravarCanal(client, "loja", nova(), { ...pegar(nova(), "ifood"), ativo: false }, false);
    expect(feito[1].dados).toMatchObject({ plataforma: "99food", taxa_entrega: 12.1 });
  });
});

it("artigo certo em cada lugar", () => {
  expect(["ifood", "99food", "keeta", "balcao"].map((c) => noCanal(c as Canal["id"]))).toEqual(["no iFood", "no 99Food", "na Keeta", "no balcão"]);
});
