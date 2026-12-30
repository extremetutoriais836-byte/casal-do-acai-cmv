import { describe, expect, it } from "vitest";
import { arredondar90, calcularCopo, contaDaVenda, simularDesconto, situacaoDoPreco, type LojaCalc } from "./calculo";
import { canaisDaLoja, paraLinha } from "./canais";
import { TAXAS_PLATAFORMAS_PADRAO } from "./plataformas";
import { csvDosPrecos, textoDaLista, textoEmColunas } from "./precos";

/** Preço de tabela com promoção (Etapa 3D). */
const LOJA: LojaCalc = { modeloEntrega: "plataforma", taxaPlataforma: 30, taxaApp: 26.2, metaLucro: 4, folgaPct: 0, gastoFixoMes: 0, coposMes: null, metaMensal: null };
const copo = (x: Partial<LojaCalc> = {}, custo = 10.98, precoVenda: number | null = null) =>
  calcularCopo(
    { id: "f", nome: "Copo 500 ml", adicionaisGratisMax: 0, precoVenda, itens: [{ insumoId: "i", quantidade: 1, tipo: "base" }] },
    [{ id: "i", nome: "Tudo", custoUnitario: custo, unidadeBase: "un" }],
    { ...LOJA, ...x }
  );

describe("o número do plano", () => {
  it("iFood com 20 %: 25,90 na tabela, sobra 4,31", () => {
    const r = copo({ descontoPct: 20 });
    expect([r.precoTabela.toFixed(2), r.precoSugerido.toFixed(2), r.sobra.toFixed(2)]).toEqual(["25.90", "20.72", "4.31"]);
  });
  it("sem desconto, tabela e preço pago são o mesmo de sempre: 20,90", () => {
    for (const descontoPct of [undefined, 0]) {
      const r = copo({ descontoPct });
      expect(r.precoTabela).toBe(r.precoSugerido);
      expect(r.precoTabela).toBe(arredondar90(r.precoIdealBruto));
    }
  });
});

describe("com qualquer desconto", () => {
  it("sobra pelo menos o que o lojista quer, e as partes somam o que o cliente paga", () => {
    for (let d = 0; d <= 50; d += 2.5) {
      for (const taxaApp of [0, 12.1, 26.2]) {
        for (const entregaPorItem of [0, 4.25]) {
          const r = copo({ descontoPct: d, taxaApp, entregaPorItem }, 5 + d / 7);
          expect(r.sobra).toBeGreaterThanOrEqual(4 - 0.005);
          expect(Number((r.precoTabela % 1).toFixed(2))).toBe(0.9);
          expect(Math.round(contaDaVenda(r).reduce((a, p) => a + p.valor, 0) * 100)).toBe(Math.round(r.precoSugerido * 100));
        }
      }
    }
  });
  it("não passa de 50 %", () => expect(copo({ descontoPct: 80 }).descontoPct).toBe(50));
  it("o simulador parte da tabela: no desconto habitual dá a mesma sobra", () => {
    const r = copo({ descontoPct: 20 });
    expect(simularDesconto(r, 20).sobra).toBeCloseTo(r.sobra, 9);
    expect(simularDesconto(r, 0).preco).toBeCloseTo(25.9, 9);
  });
  it("o preço de hoje é o da tabela, e a sobra desconta a promoção", () => {
    const r = copo({ descontoPct: 20 }, 10.98, 20.9);
    expect(r.sobraAtual!.toFixed(2)).toBe("1.36");
    expect([situacaoDoPreco(r), situacaoDoPreco(copo({ descontoPct: 20 }, 10.98, 25.5)), situacaoDoPreco(copo({}, 10.98, 20.9))]).toEqual(["abaixo", "cobre", "cobre"]);
  });
});

describe("para levar embora", () => {
  const canais = [{ id: "ifood" as const, resultados: [copo({ descontoPct: 20 })] }, { id: "balcao" as const, resultados: [copo({ taxaApp: 0 })] }];
  it("lista e colunas trazem o preço da tabela", () => {
    const txt = textoDaLista(canais, "Loja").replace(/\u00a0/g, " ");
    expect(txt).toContain("Copo 500 ml: R$ 25,90 (com 20 % de desconto, R$ 20,72; sobram R$ 4,31)");
    expect(txt).toContain("Copo 500 ml: R$ 15,90 (sobram R$ 4,92)");
    expect(textoEmColunas(canais).replace(/\u00a0/g, " ")).toContain("R$ 25,90\tR$ 15,90");
  });
  it("a planilha ganha o desconto só quando existe", () => {
    const [cab, l] = csvDosPrecos(canais).split("\r\n").map((x) => x.split(";"));
    expect([l[cab.indexOf("preco_sugerido")], l[cab.indexOf("preco_ifood")], l[cab.indexOf("desconto_ifood")], l[cab.indexOf("preco_com_desconto_ifood")]]).toEqual(["25,90", "25,90", "20,0", "20,72"]);
    expect(l).toHaveLength(cab.length);
    expect(csvDosPrecos([canais[1], canais[1]])).not.toContain("desconto");
  });
});

it("o canal guarda e lê o desconto; conta nova começa sem", () => {
  const base = { plataforma: null, modelo_entrega: "plataforma" as const, taxa_plataforma: 30, taxa_entrega: null };
  const nova = canaisDaLoja({ ...base, canais: [] }, TAXAS_PLATAFORMAS_PADRAO);
  expect(nova.every((c) => c.descontoPct === 0)).toBe(true);
  const linha = { ...paraLinha({ ...nova[0], descontoPct: 20 }), desconto_pct: "20" };
  expect(canaisDaLoja({ ...base, canais: [linha] }, TAXAS_PLATAFORMAS_PADRAO)[0].descontoPct).toBe(20);
});
