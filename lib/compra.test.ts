import { describe, it, expect } from "vitest";
import {
  contaDaLista, estimarPeso, mesclarPesos, paraLinha, perguntaRendimento, PESOS_MEDIOS_PADRAO,
  resumoCompra, sugerirNoCopo, textoCompraSalva, unidadeGravada, usoSugerido, usosPossiveis,
} from "./compra";
import {
  alertasPendentes, confirmarAlerta, conferirInsumo, conferirItem, deInsumoSalvo, podeSalvar, type CadastroInsumo,
} from "./sanidade";
import { calcularCopo } from "./calculo";
import { paraFichaCalc, indexarCalc, type InsumoRow } from "./cardapio";

/** brl() usa espaço que não quebra; compara com espaço comum. */
const t = (s: string | null | undefined) => (s ?? "").replace(/\u00a0/g, " ");

const banana: CadastroInsumo = {
  nome: "Banana", categoria: "fruta", preco: 9.99,
  compra: { quantidade: 12, unidade: "un" }, unidadeUso: "kg",
  rendimento: { quantidade: 900, unidade: "g" }, rendimentoOrigem: "medido",
};

describe("paraLinha e resumo", () => {
  it("12 bananas, R$ 9,99, 900 g: R$ 11,10 o quilo e R$ 0,33 a porção de 30 g", () => {
    const l = paraLinha(banana)!;
    expect(l).toMatchObject({
      quantidade_embalagem: 0.9, unidade_medida: "kg", compra_quantidade: 12, compra_unidade: "un", rendimento_origem: "medido",
    });
    const r = resumoCompra(l, "fruta");
    expect(r.comprou).toBe("12 bananas");
    expect(r.rendeu).toBe("900 g sem casca");
    expect(t(r.divisao)).toBe("R$ 9,99 ÷ 0,9 kg");
    expect(t(r.resultado)).toBe("R$ 11,10 o quilo");
    expect(t(r.porcao!.custo)).toBe("R$ 0,33");
  });

  it("fruta por quilo com casca: 1 kg por R$ 6,00 que rende 650 g = R$ 9,23 o quilo", () => {
    const l = paraLinha({ ...banana, preco: 6, compra: { quantidade: 1, unidade: "kg" }, rendimento: { quantidade: 650, unidade: "g" } })!;
    expect(t(resumoCompra(l, "fruta").resultado)).toBe("R$ 9,23 o quilo");
    expect(resumoCompra(l, "fruta").comprou).toBe("1 kg de Banana");
  });

  it("pacote de 50 copos por R$ 45,00 = R$ 0,90 cada, sem porção", () => {
    const l = paraLinha({
      nome: "Copo 300 ml", categoria: "embalagem", preco: 45, compra: { quantidade: 1, unidade: "pacote" }, unidadeUso: "un",
      rendimento: { quantidade: 50, unidade: "un" },
    })!;
    const r = resumoCompra(l, "embalagem");
    expect(t(r.divisao)).toBe("R$ 45,00 ÷ 50 unidades");
    expect(t(r.resultado)).toBe("R$ 0,90 cada");
    expect(r.porcao).toBeNull();
  });

  it("caixa de 10 L de açaí: em gramas não fecha sem o peso; em ml, fecha", () => {
    const caixa: CadastroInsumo = { nome: "Açaí", preco: 110, compra: { quantidade: 10, unidade: "L" }, unidadeUso: "kg" };
    expect(paraLinha(caixa)).toBeNull();
    expect(podeSalvar(conferirInsumo(caixa))).toBe(false);
    expect(paraLinha({ ...caixa, rendimento: { quantidade: 8.5, unidade: "kg" } })).toMatchObject({ quantidade_embalagem: 8.5, unidade_medida: "kg" });
    expect(paraLinha({ ...caixa, unidadeUso: "L" })).toMatchObject({ quantidade_embalagem: 10, unidade_medida: "L", rendimento_origem: null });
    expect(podeSalvar(conferirInsumo({ ...caixa, unidadeUso: "L" }))).toBe(true);
  });

  it("dúzia sem peso não fecha", () => {
    expect(paraLinha({ ...banana, compra: { quantidade: 1, unidade: "duzia" }, rendimento: null })).toBeNull();
  });

  it("o que o lojista confirmou continua confirmado depois de gravado", () => {
    const caro = { ...banana, preco: 30 };
    const a = conferirInsumo(caro);
    expect(a.map((x) => x.codigo)).toEqual(["custo_fora_da_faixa"]);
    const ok = confirmarAlerta([], a[0]);
    expect(alertasPendentes(conferirInsumo(deInsumoSalvo(paraLinha(caro)!)), ok)).toEqual([]);
  });
});

describe("como é medido no copo", () => {
  it("sugere pela categoria; quem não é reconhecido escolhe", () => {
    expect(usoSugerido("fruta", "un")).toBe("g");
    expect(usoSugerido("embalagem", "pacote")).toBe("un");
    expect(usoSugerido("gelado", "L")).toBe("g");
    expect(usoSugerido("liquido", "caixa")).toBe("ml");
    expect(usoSugerido(null, "caixa")).toBeNull();
    expect(usoSugerido(null, "kg")).toBe("g");
    expect(usosPossiveis("L")).toEqual(["ml", "g"]);
  });

  it("quem estava em g continua em g; só muda quando muda a medida", () => {
    expect(unidadeGravada("g", "g")).toBe("g");
    expect(unidadeGravada("g", "kg")).toBe("kg");
    expect(unidadeGravada("g", "un")).toBe("kg");
    expect(unidadeGravada("ml")).toBe("L");
  });
});

describe("perguntaRendimento", () => {
  const p = (cat: Parameters<typeof perguntaRendimento>[0], q: number, u: Parameters<typeof perguntaRendimento>[1]["unidade"], uso: "g" | "ml" | "un") =>
    perguntaRendimento(cat, { quantidade: q, unidade: u }, uso);
  it("obrigatória quando a compra não vira a medida do copo", () => {
    expect(p("fruta", 12, "un", "g")).toMatchObject({ texto: "Quanto rendeu, já sem casca?", obrigatoria: true });
    expect(p("gelado", 10, "L", "g")).toMatchObject({ texto: "Quanto pesa?", obrigatoria: true });
    expect(p("embalagem", 2, "pacote", "un")).toMatchObject({ texto: "Quantas unidades vêm?", ajuda: "Some tudo: 2 pacotes.", obrigatoria: true });
    expect(p("liquido", 1, "caixa", "ml")).toMatchObject({ texto: "Quanto vem dentro?", obrigatoria: true });
  });
  it("fruta por quilo pergunta, mas pode ficar em branco; o resto não pergunta", () => {
    expect(p("fruta", 1, "kg", "g")).toMatchObject({ obrigatoria: false });
    expect(p("po", 1, "kg", "g")).toBeNull();
    expect(p("embalagem", 100, "un", "un")).toBeNull();
    expect(p("gelado", 10, "L", "ml")).toBeNull();
  });
});

describe("pesos médios", () => {
  it("12 bananas x 75 g = 900 g; dúzia também", () => {
    expect(estimarPeso("Banana prata", { quantidade: 12, unidade: "un" }, PESOS_MEDIOS_PADRAO)?.total).toBe(900);
    expect(estimarPeso("Banana", { quantidade: 1, unidade: "duzia" }, PESOS_MEDIOS_PADRAO)?.total).toBe(900);
  });
  it("sem média validada, ou comprado por caixa: não estima", () => {
    expect(estimarPeso("Manga", { quantidade: 12, unidade: "un" }, PESOS_MEDIOS_PADRAO)).toBeNull();
    expect(estimarPeso("Banana", { quantidade: 1, unidade: "caixa" }, PESOS_MEDIOS_PADRAO)).toBeNull();
  });
  it("config: ausente = padrão; linha ruim sai; lista vazia é escolha da Locus", () => {
    expect(mesclarPesos(undefined)).toBe(PESOS_MEDIOS_PADRAO);
    expect(mesclarPesos([])).toEqual([]);
    expect(mesclarPesos([{ item: "Kiwi", gramas: 70 }, { item: "", gramas: 5 }, { item: "uva", gramas: 0 }])).toEqual([{ item: "kiwi", gramas: 70 }]);
  });
});

describe("lista", () => {
  it("mostra a conta: R$ 17,00 em 1,7 kg", () => {
    expect(t(contaDaLista({ preco_pago: 17, quantidade_embalagem: 1.7, unidade_medida: "kg" }))).toBe("R$ 17,00 ÷ 17 porções de 100 g = R$ 1,00 cada");
    expect(t(contaDaLista({ preco_pago: 100, quantidade_embalagem: 100, unidade_medida: "un" }))).toBe("R$ 100,00 ÷ 100 unidades = R$ 1,00 cada");
    expect(contaDaLista({ preco_pago: 0, quantidade_embalagem: 1, unidade_medida: "kg" })).toBeNull();
  });
  it("cadastro antigo mostra como antes; novo mostra o que rendeu", () => {
    const antigo = { nome: "Açaí", preco_pago: 98, quantidade_embalagem: 10, unidade_medida: "kg", como_compra: "caixa 10 kg" };
    expect(textoCompraSalva(antigo)).toBe("10 kg · caixa 10 kg");
    expect(textoCompraSalva(paraLinha(banana)!)).toBe("12 unidades · dá para usar 900 g");
  });
});

describe("copos que já usam o ingrediente", () => {
  it("banana de unidade para grama: 1 banana no copo vira 75 g", () => {
    expect(sugerirNoCopo(1, "un", paraLinha(banana)!)).toBe(75);
  });
  it("sem relação com a compra, não sugere", () => {
    expect(sugerirNoCopo(1, "un", paraLinha({ ...banana, compra: { quantidade: 1, unidade: "kg" } })!)).toBeNull();
  });

  const custoNoCopo = (ins: Omit<InsumoRow, "id" | "nome" | "custo_por_unidade" | "como_compra">, quantidade: number) => {
    const row: InsumoRow = { id: "b", nome: "Banana", como_compra: null, ...ins, custo_por_unidade: ins.preco_pago / ins.quantidade_embalagem };
    const porId = new Map([["b", row]]);
    const ficha = { id: "f", nome_prato: "Copo", preco_venda: 0, tamanho_ml: 500, adicionais_gratis_max: 0, meta_lucro: null, ordem: 0, origem_template: null,
      itens: [{ id: "i", insumo_id: "b", quantidade_utilizada: quantidade, tipo: "base" as const }] };
    return calcularCopo(paraFichaCalc(ficha, porId), indexarCalc([row]), {
      modeloEntrega: "plataforma", taxaPlataforma: 30, metaLucro: 4, folgaPct: 0, coposMes: null, gastoFixoMes: 0,
    } as Parameters<typeof calcularCopo>[2]).custoIngredientes;
  };

  it("banana errada (12 g, 0,04 g no copo) corrigida: R$ 0,444", () => {
    const errada = deInsumoSalvo({ nome: "Banana", preco_pago: 9.99, quantidade_embalagem: 12, unidade_medida: "g" });
    expect(conferirInsumo(errada).map((a) => a.codigo)).toContain("custo_fora_da_faixa");
    expect(conferirItem({ nomeInsumo: "Banana", unidadeInsumo: "g", quantidade: 0.04 }, { tamanhoMl: 500 })[0].sugestao).toBeCloseTo(40);
    const l = paraLinha({ ...banana, unidadeUso: unidadeGravada("g", "g") })!;
    expect(l).toMatchObject({ quantidade_embalagem: 900, unidade_medida: "g" });
    expect(custoNoCopo(l, 40)).toBeCloseTo(0.444, 6);
  });

  it("editar a compra em g ou em kg dá o mesmo custo no copo", () => {
    const kg = { preco_pago: 98, quantidade_embalagem: 10, unidade_medida: "kg" };
    const g = { preco_pago: 98, quantidade_embalagem: 10000, unidade_medida: "g" };
    expect(custoNoCopo(kg, 0.04)).toBeCloseTo(custoNoCopo(g, 40), 10);
  });
});
