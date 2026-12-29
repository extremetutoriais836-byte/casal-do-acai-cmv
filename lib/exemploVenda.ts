import { calcularCopo, sobraNoPreco, type InsumoCalc, type LojaCalc } from "./calculo";
import { TAXAS_PLATAFORMAS_PADRAO } from "./plataformas";

/**
 * O exemplo da página de venda, calculado pelo MESMO motor do app — e não
 * escrito à mão — para a vitrine nunca prometer um número que a calculadora
 * não entrega. É o exemplo de referência da spec (copo de 300 ml), travado
 * em lib/exemploVenda.test.ts.
 */

const INSUMOS: InsumoCalc[] = [
  { id: "acai", nome: "Açaí (polpa)", custoUnitario: 98 / 10_000, unidadeBase: "g" },
  { id: "leite", nome: "Leite em pó", custoUnitario: 27.5 / 1_000, unidadeBase: "g" },
  { id: "ninho", nome: "Creme de ninho", custoUnitario: 221 / 2_600, unidadeBase: "g" },
  { id: "banana", nome: "Banana", custoUnitario: 15 / 1_000, unidadeBase: "g" },
  { id: "granola", nome: "Granola", custoUnitario: 14 / 1_000, unidadeBase: "g" },
  { id: "copo", nome: "Copo + tampa", custoUnitario: 1, unidadeBase: "un" },
  { id: "colher", nome: "Colher", custoUnitario: 83 / 500, unidadeBase: "un" },
  { id: "saco", nome: "Saco", custoUnitario: 1_000 / 5_000, unidadeBase: "un" },
];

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

export const COPO_EXEMPLO = calcularCopo(
  {
    id: "exemplo",
    nome: "Copo de 300 ml",
    tamanhoMl: 300,
    adicionaisGratisMax: 3,
    precoVenda: 18,
    itens: [
      { insumoId: "acai", quantidade: 160, tipo: "base" },
      { insumoId: "leite", quantidade: 10, tipo: "base" },
      { insumoId: "copo", quantidade: 1, tipo: "base" },
      { insumoId: "colher", quantidade: 1, tipo: "base" },
      { insumoId: "saco", quantidade: 1, tipo: "base" },
      { insumoId: "ninho", quantidade: 30, tipo: "adicional_gratis" },
      { insumoId: "banana", quantidade: 30, tipo: "adicional_gratis" },
      { insumoId: "granola", quantidade: 30, tipo: "adicional_gratis" },
    ],
  },
  INSUMOS,
  LOJA
);

const r = COPO_EXEMPLO;
const porId = (id: string) => r.itensBase.find((l) => l.insumoId === id)?.custo ?? 0;

/** As linhas da demonstração animada, na ordem em que entram. */
export const LINHAS_DEMO = [
  { rotulo: "Açaí — 160 g", valor: porId("acai") },
  { rotulo: "Leite em pó — 10 g", valor: porId("leite") },
  { rotulo: "Copo, colher e saco", valor: porId("copo") + porId("colher") + porId("saco") },
  { rotulo: "3 adicionais grátis (os mais caros)", valor: r.custoAdicionais },
  { rotulo: "Folga de 10 % (sobra, derretimento)", valor: r.folga },
  { rotulo: "Aluguel e luz, por copo", valor: r.fixoPorCopo },
];

/** Quanto o iFood fica de cada venda, no preço sugerido. */
export const TAXA_NO_PRECO = r.precoSugerido - r.precoSugerido * r.fator;

/** Preço que muita loja cobra "no olho" neste exemplo. */
export const PRECO_NO_CHUTE = 18;

/**
 * Quanto a menos fica no bolso, por copo, vendendo no chute em vez do preço
 * certo — já descontada a taxa do app.
 */
export const PERDA_POR_COPO = r.sobra - sobraNoPreco(r, PRECO_NO_CHUTE);
