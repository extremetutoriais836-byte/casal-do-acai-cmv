import { describe, it, expect } from "vitest";
import { csvDosPrecos, textoDaLista } from "./precos";
import { calcularCopo, type FichaCalc, type InsumoCalc, type LojaCalc } from "./calculo";

/**
 * Os dois formatos de saída são contrato: o texto vai para o WhatsApp do
 * lojista e o CSV abre no Excel em português. Se mudarem sem intenção, o
 * teste avisa.
 *
 * `Intl` em pt-BR separa "R$" do número com ESPAÇO INSEPARÁVEL (U+00A0),
 * não com espaço comum. Isso é certo — evita "R$" ficar sozinho no fim da
 * linha — e some ao colar no WhatsApp. Mas quebra comparação literal, daí
 * o `semNbsp()`.
 */

/** Troca espaço inseparável por espaço comum, só para comparar. */
const semNbsp = (s: string) => s.replace(/\u00a0/g, " ");

const INSUMOS: InsumoCalc[] = [
  { id: "acai", nome: "Açaí (polpa)", custoUnitario: 98 / 10_000, unidadeBase: "g" },
  { id: "copo", nome: "Copo", custoUnitario: 1, unidadeBase: "un" },
];

const LOJA: LojaCalc = {
  modeloEntrega: "plataforma",
  taxaPlataforma: 30,
  metaLucro: 5,
  folgaPct: 10,
  gastoFixoMes: 800,
  coposMes: 400,
  metaMensal: 3000,
};

function copo(id: string, nome: string, acaiG: number): FichaCalc {
  return {
    id,
    nome,
    tamanhoMl: null,
    adicionaisGratisMax: 0,
    itens: [
      { insumoId: "acai", quantidade: acaiG, tipo: "base" },
      { insumoId: "copo", quantidade: 1, tipo: "base" },
    ],
  };
}

const RESULTADOS = [
  calcularCopo(copo("a", "Copo de 300 ml", 160), INSUMOS, LOJA),
  calcularCopo(copo("b", "Copo de 500 ml", 280), INSUMOS, LOJA),
];

describe("texto para colar no WhatsApp", () => {
  const txt = textoDaLista([{ id: "ifood", resultados: RESULTADOS }], "Açaí do Centro");

  it("abre com o nome da loja", () => {
    expect(semNbsp(txt.split("\n")[0])).toBe("Preços para o iFood — Açaí do Centro");
  });

  it("traz uma linha por copo, com o preço em reais", () => {
    const linhas = txt.split("\n").map(semNbsp);
    expect(linhas[1]).toMatch(/^Copo de 300 ml: R\$ \d+,\d{2} \(sobram R\$ \d+,\d{2}\)$/);
    expect(linhas[2]).toMatch(/^Copo de 500 ml: R\$ \d+,\d{2} \(sobram R\$ \d+,\d{2}\)$/);
  });

  it("fecha explicando que a taxa já saiu", () => {
    expect(semNbsp(txt.split("\n").at(-1)!)).toBe(
      "O que sobra já está sem a taxa de 30,0 % e sem o custo de cada copo."
    );
  });

  it("informa a sobra real, e não o lucro pedido", () => {
    const r = RESULTADOS[0];
    expect(r.sobra).toBeGreaterThan(LOJA.metaLucro);
    expect(semNbsp(txt)).toContain(`(sobram R$ ${r.sobra.toFixed(2).replace(".", ",")})`);
  });

  it("não usa ponto como separador decimal em lugar nenhum", () => {
    expect(semNbsp(txt)).not.toMatch(/R\$ \d+\.\d{2}/);
  });
});

describe("planilha", () => {
  const csv = csvDosPrecos([{ id: "ifood", resultados: RESULTADOS }]);
  const linhas = csv.split("\r\n");

  it("tem o cabeçalho que a spec define, na ordem", () => {
    expect(linhas[0]).toBe(
      "copo;custo_ingredientes;folga;custo_copo;fixo_por_copo;custo_total;" +
        "taxa_pct;meta_lucro;preco_sugerido;sobra;cmv_pct;piso"
    );
  });

  it("tem uma linha por copo", () => {
    expect(linhas).toHaveLength(RESULTADOS.length + 1);
  });

  it("usa vírgula decimal e ponto e vírgula como separador", () => {
    const campos = linhas[1].split(";");
    expect(campos).toHaveLength(12);
    for (const c of campos.slice(1)) {
      expect(c).toMatch(/^-?\d+,\d+$/);
    }
  });

  it("os números batem com o motor", () => {
    const r = RESULTADOS[0];
    const campos = linhas[1].split(";");
    expect(campos[0]).toBe(r.nome);
    expect(campos[3]).toBe(r.custoCopo.toFixed(2).replace(".", ","));
    expect(campos[8]).toBe(r.precoSugerido.toFixed(2).replace(".", ","));
    expect(campos[9]).toBe(r.sobra.toFixed(2).replace(".", ","));
    expect(campos[11]).toBe(r.piso.toFixed(2).replace(".", ","));
  });

  it("nome com ponto e vírgula não quebra a coluna", () => {
    const esquisito = calcularCopo(
      copo("c", "Copo grande; o maior", 400),
      INSUMOS,
      LOJA
    );
    const linha = csvDosPrecos([{ id: "ifood", resultados: [esquisito] }]).split("\r\n")[1];
    expect(linha.split(";")).toHaveLength(12);
    expect(linha.startsWith("Copo grande, o maior;")).toBe(true);
  });
});

describe("vendendo em mais de um lugar", () => {
  const em = (taxaApp: number, entregaPorItem = 0) =>
    [copo("a", "Copo de 300 ml", 160), copo("b", "Copo de 500 ml", 280)].map((c) =>
      calcularCopo(c, INSUMOS, { ...LOJA, taxaApp, entregaPorItem })
    );
  const canais = [
    { id: "ifood" as const, resultados: em(26.2) },
    { id: "99food" as const, resultados: em(12.1, 4.25) },
    { id: "balcao" as const, resultados: em(0) },
  ];
  const br = (n: number) => n.toFixed(2).replace(".", ",");

  it("o texto traz um bloco por lugar, com o preço de cada um", () => {
    const linhas = semNbsp(textoDaLista(canais, "Açaí do Centro")).split("\n");
    expect(linhas[0]).toBe("Preços — Açaí do Centro");
    for (const [titulo, c] of [["iFood", canais[0]], ["99Food", canais[1]], ["Balcão", canais[2]]] as const) {
      const k = linhas.indexOf(titulo);
      expect(linhas[k + 1]).toBe(`Copo de 300 ml: R$ ${br(c.resultados[0].precoSugerido)} (sobram R$ ${br(c.resultados[0].sobra)})`);
    }
  });

  it("a planilha mantém as colunas de sempre e soma quatro por lugar", () => {
    const [cab, l1] = csvDosPrecos(canais).split("\r\n").map((l) => l.split(";"));
    expect(cab).toHaveLength(12 + 4 * 3);
    expect(l1).toHaveLength(cab.length);
    expect(l1[cab.indexOf("preco_balcao")]).toBe(br(canais[2].resultados[0].precoSugerido));
    expect(l1[cab.indexOf("entrega_99food")]).toBe("4,25");
    expect(l1[cab.indexOf("preco_sugerido")]).toBe(l1[cab.indexOf("preco_ifood")]);
  });

  it("só no balcão, o texto não fala em taxa", () => {
    const txt = semNbsp(textoDaLista([canais[2]], "Açaí do Centro"));
    expect(txt).toContain("Preços para o balcão — Açaí do Centro");
    expect(txt).not.toContain("taxa");
  });
});
