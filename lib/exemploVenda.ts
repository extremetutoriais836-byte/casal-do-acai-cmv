import { calcularCopo, sobraNoPreco, type InsumoCalc, type LojaCalc, type ResultadoCopo } from "./calculo";
import { TAXAS_PLATAFORMAS_PADRAO } from "./plataformas";

/**
 * Os exemplos da página de venda, calculados pelo MESMO motor do app — e não
 * escritos à mão — para a vitrine nunca prometer um número que a calculadora
 * não entrega. Açaí é o exemplo de referência da spec; os outros são as
 * receitas dos cardápios modelo. Travados em lib/exemploVenda.test.ts.
 */

/** Tipos de loja que têm página própria (os que têm cardápio modelo). */
export type Ramo = "acaiteria" | "hamburgueria" | "marmitaria" | "pizzaria";

export interface ExemploVenda {
  /** "copo de 300 ml" */
  rotulo: string;
  /** "copo de açaí de 300 ml" */
  nome: string;
  r: ResultadoCopo;
  /** As linhas da demonstração animada, na ordem em que entram. */
  linhas: { rotulo: string; valor: number }[];
  /** Quanto o iFood fica de cada venda, no preço sugerido. */
  taxaNoPreco: number;
  /** Preço "no olho" do exemplo. */
  precoNoChute: number;
  /** Quanto a menos fica no bolso, por item, no chute — já sem a taxa do app. */
  perdaPorItem: number;
  /** O primeiro "onde o lucro escapa": o que mais se esquece neste ramo. */
  vazamento: { titulo: string; valor: number; texto: string };
}

const LOJA: LojaCalc = {
  modeloEntrega: "plataforma",
  taxaPlataforma: 30,
  // iFood, Plano Entrega: a mesma taxa que o app usa para quem escolhe o plano.
  taxaApp: TAXAS_PLATAFORMAS_PADRAO.ifood.plataforma,
  metaLucro: 5,
  folgaPct: 10,
  gastoFixoMes: 800,
  coposMes: 400,
  metaMensal: 3000,
};

/** id, preço da compra, quanto rende em g ou un, unidade, quantidade no item. */
type Item = [id: string, preco: number, rende: number, un: "g" | "un", vai: number, tipo?: "adicional_gratis"];

function montar(p: {
  rotulo: string;
  nome: string;
  itens: Item[];
  /** Linhas da demonstração: rótulo e os ingredientes que ela soma. */
  grupos: [rotulo: string, ids: string[]][];
  precoNoChute: number;
  metaLucro?: number;
  adicionais?: number;
  vazamento: (custo: (ids: string[]) => number, r: ResultadoCopo) => ExemploVenda["vazamento"];
}): ExemploVenda {
  const insumos: InsumoCalc[] = p.itens.map(([id, preco, rende, un]) => ({ id, nome: id, custoUnitario: preco / rende, unidadeBase: un }));
  const r = calcularCopo(
    {
      id: p.rotulo,
      nome: p.nome,
      adicionaisGratisMax: p.adicionais ?? 0,
      itens: p.itens.map(([id, , , , quantidade, tipo]) => ({ insumoId: id, quantidade, tipo: tipo ?? "base" })),
    },
    insumos,
    { ...LOJA, metaLucro: p.metaLucro ?? LOJA.metaLucro }
  );
  const custo = (ids: string[]) => r.itensBase.filter((l) => ids.includes(l.insumoId)).reduce((a, l) => a + l.custo, 0);
  return {
    rotulo: p.rotulo,
    nome: p.nome,
    r,
    linhas: [
      ...p.grupos.map(([rotulo, ids]) => ({ rotulo, valor: custo(ids) })),
      ...(r.custoAdicionais > 0 ? [{ rotulo: `${p.adicionais} adicionais grátis (os mais caros)`, valor: r.custoAdicionais }] : []),
      { rotulo: "Folga de 10 % (mão pesada)", valor: r.folga },
      { rotulo: "Aluguel e luz, por venda", valor: r.fixoPorCopo },
    ],
    taxaNoPreco: r.precoSugerido - r.precoSugerido * r.fator,
    precoNoChute: p.precoNoChute,
    perdaPorItem: r.sobra - sobraNoPreco(r, p.precoNoChute),
    vazamento: p.vazamento(custo, r),
  };
}

export const EXEMPLOS: Record<Ramo, ExemploVenda> = {
  acaiteria: montar({
    rotulo: "copo de 300 ml",
    nome: "copo de açaí de 300 ml",
    adicionais: 3,
    precoNoChute: 18,
    itens: [
      ["acai", 98, 10_000, "g", 160],
      ["leite", 27.5, 1_000, "g", 10],
      ["copo", 1, 1, "un", 1],
      ["colher", 83, 500, "un", 1],
      ["saco", 1_000, 5_000, "un", 1],
      ["ninho", 221, 2_600, "g", 30, "adicional_gratis"],
      ["banana", 15, 1_000, "g", 30, "adicional_gratis"],
      ["granola", 14, 1_000, "g", 30, "adicional_gratis"],
    ],
    grupos: [
      ["Açaí — 160 g", ["acai"]],
      ["Leite em pó — 10 g", ["leite"]],
      ["Copo, colher e saco", ["copo", "colher", "saco"]],
    ],
    vazamento: (_, r) => ({
      titulo: "Adicional grátis sem conta",
      valor: r.custoAdicionais,
      texto: "O cliente escolhe os 3 mais caros. Se o preço não prevê isso, sai do seu bolso.",
    }),
  }),
  hamburgueria: montar({
    rotulo: "hambúrguer simples",
    nome: "hambúrguer simples",
    precoNoChute: 24,
    itens: [
      ["pao", 18, 10, "un", 1],
      ["carne", 38, 1_000, "g", 150],
      ["queijo", 42, 1_000, "g", 30],
      ["alface", 12, 1_000, "g", 15],
      ["tomate", 8, 1_000, "g", 25],
      ["molho", 25, 1_000, "g", 20],
      ["caixa", 90, 100, "un", 1],
      ["sacola", 50, 100, "un", 1],
    ],
    grupos: [
      ["Pão", ["pao"]],
      ["Carne — 150 g", ["carne"]],
      ["Queijo, salada e molho", ["queijo", "alface", "tomate", "molho"]],
      ["Caixa e sacola", ["caixa", "sacola"]],
    ],
    vazamento: (custo) => ({
      titulo: "Embalagem que ninguém contou",
      valor: custo(["caixa", "sacola"]),
      texto: "Caixa e sacola saem em todo pedido. Fora do preço, quem paga é você.",
    }),
  }),
  marmitaria: montar({
    rotulo: "marmita M",
    nome: "marmita M",
    precoNoChute: 23,
    itens: [
      ["arroz", 6, 2_500, "g", 220],
      ["feijao", 8, 2_200, "g", 140],
      ["macarrao", 8, 2_200, "g", 90],
      ["carne", 40, 750, "g", 130],
      ["salada", 12, 1_000, "g", 70],
      ["marmitex", 80, 100, "un", 1],
      ["talher", 25, 100, "un", 1],
      ["sacola", 50, 100, "un", 1],
    ],
    grupos: [
      ["Arroz, feijão e macarrão", ["arroz", "feijao", "macarrao"]],
      ["Carne — 130 g já pronta", ["carne"]],
      ["Salada", ["salada"]],
      ["Marmitex, talher e sacola", ["marmitex", "talher", "sacola"]],
    ],
    vazamento: (custo) => ({
      titulo: "Carne que encolhe na panela",
      // 1 kg cru vira 750 g: a diferença entre contar pelo peso pronto e pelo cru.
      valor: custo(["carne"]) * (1 - 750 / 1_000),
      texto: "1 kg de carne crua rende uns 750 g pronta. Quem faz a conta pelo peso cru cobra menos do que gasta.",
    }),
  }),
  pizzaria: montar({
    rotulo: "pizza grande de mussarela",
    nome: "pizza grande de mussarela",
    metaLucro: 10,
    precoNoChute: 38,
    itens: [
      ["massa", 8, 1_000, "g", 350],
      ["molho", 12, 1_000, "g", 100],
      ["oregano", 50, 1_000, "g", 2],
      ["mussarela", 38, 1_000, "g", 250],
      ["caixa", 260, 100, "un", 1],
    ],
    grupos: [
      ["Massa — 350 g", ["massa"]],
      ["Molho e orégano", ["molho", "oregano"]],
      ["Mussarela — 250 g", ["mussarela"]],
      ["Caixa", ["caixa"]],
    ],
    vazamento: (custo) => ({
      titulo: "Caixa que ninguém contou",
      valor: custo(["caixa"]),
      texto: "A caixa sai em toda pizza. Fora do preço, quem paga é você.",
    }),
  }),
};
