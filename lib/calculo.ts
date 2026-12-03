/**
 * MOTOR DE CÁLCULO — fonte única da verdade. Módulo PURO: sem Supabase,
 * sem React, sem acesso a rede. Toda tela importa daqui; nenhuma conta é
 * feita dentro de componente.
 *
 * Ordem das contas (spec §3.3):
 *
 *   taxa            = modelo === 'propria' ? 15,5 : taxaPlataforma
 *   fator           = 1 − taxa/100
 *   custoBase       = Σ itens base (quantidade × custoUnitario)
 *   custoAdicionais = soma dos N maiores adicionais grátis (N = adicionaisGratisMax)
 *   custoCopo       = (custoBase + custoAdicionais) × (1 + folgaPct/100)
 *   fixoPorCopo     = coposMes > 0 ? gastoFixoMes / coposMes : 0
 *   custoTotal      = custoCopo + fixoPorCopo
 *   precoIdealBruto = (custoTotal + meta) / fator
 *   precoSugerido   = arredondar90(precoIdealBruto)
 *   sobra(p)        = p × fator − custoTotal
 *   cmvPct(p)       = custoCopo / p × 100
 *   piso            = custoTotal / fator
 *
 * Tudo em ponto flutuante completo. Arredondar SÓ na exibição.
 */

export const TAXA_PROPRIA = 15.5;
export const TAXA_PLATAFORMA_PADRAO = 30.0;
export const FOLGA_PADRAO_PCT = 10;
export const META_LUCRO_PADRAO = 4.0;

export type ModeloEntrega = "propria" | "plataforma";
export type TipoItem = "base" | "adicional_gratis";
export type UnidadeBase = "g" | "ml" | "un";

/* ------------------------------------------------------------------ *
 *  Unidades (spec §3.1)
 * ------------------------------------------------------------------ */

/**
 * Preço de vitrine do insumo. "R$ 0,0098 por grama" não diz nada ao dono;
 * "R$ 0,98 por 100 g" diz. Unidade avulsa (un) não tem por que multiplicar.
 */
export function custoPor100(custoUnitario: number, unidadeBase: UnidadeBase): number {
  return unidadeBase === "un" ? custoUnitario : custoUnitario * 100;
}

/** Rótulo que acompanha custoPor100(): "/ 100 g", "/ 100 ml" ou "/ un". */
export function rotuloPor100(unidadeBase: UnidadeBase): string {
  return unidadeBase === "un" ? "/ un" : `/ 100 ${unidadeBase}`;
}

/* ------------------------------------------------------------------ *
 *  Arredondamento comercial
 * ------------------------------------------------------------------ */

/**
 * Sobe para o próximo valor terminado em ,90 — o preço que o lojista
 * realmente digita no iFood.
 *   19,49 → 19,90 · 19,90 → 19,90 · 19,95 → 20,90 · 22,34 → 22,90
 *
 * O toFixed(6) antes do ceil não é enfeite. Quando o preço ideal vem de
 * uma divisão, ele pode cair um fio ACIMA de um ,90 exato — por exemplo
 * 14,63 / 0,7 = 20.900000000000002. Sem normalizar, o ceil enxerga
 * 20.000000000000004, sobe para 21 e o copo ganha R$ 1,00 de preço do
 * nada. Com a normalização, 20,90 continua 20,90.
 */
export function arredondar90(p: number): number {
  if (!Number.isFinite(p)) return NaN;
  return Math.ceil(Number((p - 0.9).toFixed(6))) + 0.9;
}

/** Arredonda para centavos — usar só onde o valor É um preço de verdade. */
export function emCentavos(p: number): number {
  return Math.round(p * 100) / 100;
}

/* ------------------------------------------------------------------ *
 *  Entradas
 * ------------------------------------------------------------------ */

export interface InsumoCalc {
  id: string;
  nome: string;
  /** Custo de UMA unidade-base (1 g, 1 ml ou 1 un). */
  custoUnitario: number;
  unidadeBase: UnidadeBase;
}

export interface ItemFichaCalc {
  insumoId: string;
  /** Quantidade na unidade-base do insumo. */
  quantidade: number;
  tipo: TipoItem;
}

export interface FichaCalc {
  id: string;
  nome: string;
  tamanhoMl?: number | null;
  itens: ItemFichaCalc[];
  /** Quantos adicionais grátis o cliente pode escolher (0–10). */
  adicionaisGratisMax: number;
  /** Override da meta de lucro da loja, em R$, só para este copo. */
  metaLucro?: number | null;
  /** Preço que o lojista cobra HOJE (para comparar com o sugerido). */
  precoVenda?: number | null;
}

export interface LojaCalc {
  modeloEntrega: ModeloEntrega;
  taxaPlataforma: number;
  metaLucro: number;
  folgaPct: number;
  gastoFixoMes: number;
  coposMes: number | null;
  metaMensal: number | null;
}

/* ------------------------------------------------------------------ *
 *  Taxa da plataforma
 * ------------------------------------------------------------------ */

/** Entrega própria tem taxa fixa; a taxa digitada só vale para plataforma. */
export function taxaEntrega(loja: Pick<LojaCalc, "modeloEntrega" | "taxaPlataforma">): number {
  return loja.modeloEntrega === "propria" ? TAXA_PROPRIA : loja.taxaPlataforma;
}

/* ------------------------------------------------------------------ *
 *  Saídas
 * ------------------------------------------------------------------ */

export interface LinhaItem {
  insumoId: string;
  nome: string;
  /** Quantidade na unidade-base. */
  quantidade: number;
  unidadeBase: UnidadeBase;
  custoUnitario: number;
  /** Quanto este item custa neste copo. */
  custo: number;
  /** Participação no custo dos ingredientes (%). */
  pctDoCusto: number;
  /**
   * Só para adicional grátis: este entrou na conta (está entre os N mais
   * caros)? Em item base é sempre true.
   */
  contado: boolean;
  /** Insumo apagado — não deveria acontecer, mas a tela não pode quebrar. */
  orfao: boolean;
}

export interface ResultadoCopo {
  fichaId: string;
  nome: string;
  tamanhoMl: number | null;

  taxa: number;
  fator: number;

  /** Σ dos itens que sempre vão no copo. */
  custoBase: number;
  /** Soma dos N adicionais grátis mais caros. */
  custoAdicionais: number;
  /** custoBase + custoAdicionais, ainda SEM folga. */
  custoIngredientes: number;
  /** Quantos reais a folga acrescentou. */
  folga: number;
  folgaPct: number;
  /** Custo de montar o copo, com folga. Sem rateio de gasto fixo. */
  custoCopo: number;

  fixoPorCopo: number;
  custoTotal: number;

  metaLucro: number;
  /** Override por ficha em uso? */
  metaPropria: boolean;

  precoIdealBruto: number;
  precoSugerido: number;
  /** Quanto sobra no bolso no preço sugerido. */
  sobra: number;
  margemPct: number;
  cmvPct: number;
  /** Abaixo disso, cada venda dá prejuízo. */
  piso: number;

  /** Preço cobrado hoje, se houver. */
  precoVenda: number | null;
  /** precoVenda − precoSugerido (negativo = está vendendo barato). */
  diferencaDoSugerido: number | null;
  sobraAtual: number | null;

  itensBase: LinhaItem[];
  adicionais: LinhaItem[];
  /** Quantos adicionais grátis entraram de fato na conta. */
  adicionaisContados: number;
  adicionaisGratisMax: number;
}

/* ------------------------------------------------------------------ *
 *  Cálculo de um copo
 * ------------------------------------------------------------------ */

function linha(
  item: ItemFichaCalc,
  insumo: InsumoCalc | undefined,
  contado: boolean
): LinhaItem {
  if (!insumo) {
    return {
      insumoId: item.insumoId,
      nome: "Ingrediente removido",
      quantidade: item.quantidade,
      unidadeBase: "un",
      custoUnitario: 0,
      custo: 0,
      pctDoCusto: 0,
      contado,
      orfao: true,
    };
  }
  return {
    insumoId: insumo.id,
    nome: insumo.nome,
    quantidade: item.quantidade,
    unidadeBase: insumo.unidadeBase,
    custoUnitario: insumo.custoUnitario,
    custo: item.quantidade * insumo.custoUnitario,
    pctDoCusto: 0, // preenchido depois, quando o total é conhecido
    contado,
    orfao: false,
  };
}

export function calcularCopo(
  ficha: FichaCalc,
  insumos: Map<string, InsumoCalc> | InsumoCalc[],
  loja: LojaCalc
): ResultadoCopo {
  const porId =
    insumos instanceof Map ? insumos : new Map(insumos.map((i) => [i.id, i]));

  // 1) Itens base: todos entram.
  const itensBase = ficha.itens
    .filter((i) => i.tipo === "base")
    .map((i) => linha(i, porId.get(i.insumoId), true));
  const custoBase = itensBase.reduce((acc, l) => acc + l.custo, 0);

  // 2) Adicionais grátis: o cliente escolhe N, e ele escolhe os melhores.
  //    Contar os N MAIS CAROS é o pior caso — é assim que o preço aguenta
  //    qualquer combinação que o cliente montar.
  const max = Math.max(0, Math.trunc(ficha.adicionaisGratisMax ?? 0));
  const adicionais = ficha.itens
    .filter((i) => i.tipo === "adicional_gratis")
    .map((i) => linha(i, porId.get(i.insumoId), false))
    .sort((a, b) => b.custo - a.custo);
  for (let k = 0; k < Math.min(max, adicionais.length); k++) {
    adicionais[k].contado = true;
  }
  const adicionaisContados = Math.min(max, adicionais.length);
  const custoAdicionais = adicionais
    .filter((l) => l.contado)
    .reduce((acc, l) => acc + l.custo, 0);

  // 3) Folga: mão pesada, casca, derretimento.
  const folgaPct = Math.max(0, loja.folgaPct ?? 0);
  const custoIngredientes = custoBase + custoAdicionais;
  const custoCopo = custoIngredientes * (1 + folgaPct / 100);
  const folga = custoCopo - custoIngredientes;

  // Percentuais de cada linha sobre o custo dos ingredientes (sem folga).
  for (const l of [...itensBase, ...adicionais]) {
    l.pctDoCusto = custoIngredientes > 0 ? (l.custo / custoIngredientes) * 100 : 0;
  }

  // 4) Rateio do gasto fixo. Sem estimativa de copos/mês, não há rateio —
  //    o resultado então é "sem contar gastos fixos", e a tela diz isso.
  const coposMes = loja.coposMes ?? 0;
  const fixoPorCopo = coposMes > 0 ? (loja.gastoFixoMes ?? 0) / coposMes : 0;
  const custoTotal = custoCopo + fixoPorCopo;

  // 5) Preço.
  const taxa = taxaEntrega(loja);
  const fator = 1 - taxa / 100;
  const metaPropria = ficha.metaLucro !== null && ficha.metaLucro !== undefined;
  const metaLucro = metaPropria ? (ficha.metaLucro as number) : loja.metaLucro;

  const precoIdealBruto = fator > 0 ? (custoTotal + metaLucro) / fator : NaN;
  const precoSugerido = arredondar90(precoIdealBruto);
  const piso = fator > 0 ? custoTotal / fator : NaN;

  const sobra = precoSugerido * fator - custoTotal;
  const margemPct = precoSugerido > 0 ? (sobra / precoSugerido) * 100 : 0;
  const cmvPct = precoSugerido > 0 ? (custoCopo / precoSugerido) * 100 : 0;

  const precoVenda =
    ficha.precoVenda !== null && ficha.precoVenda !== undefined && ficha.precoVenda > 0
      ? ficha.precoVenda
      : null;

  return {
    fichaId: ficha.id,
    nome: ficha.nome,
    tamanhoMl: ficha.tamanhoMl ?? null,
    taxa,
    fator,
    custoBase,
    custoAdicionais,
    custoIngredientes,
    folga,
    folgaPct,
    custoCopo,
    fixoPorCopo,
    custoTotal,
    metaLucro,
    metaPropria,
    precoIdealBruto,
    precoSugerido,
    sobra,
    margemPct,
    cmvPct,
    piso,
    precoVenda,
    diferencaDoSugerido: precoVenda === null ? null : precoVenda - precoSugerido,
    sobraAtual: precoVenda === null ? null : precoVenda * fator - custoTotal,
    itensBase,
    adicionais,
    adicionaisContados,
    adicionaisGratisMax: max,
  };
}

/** Quanto sobra num preço qualquer, para o mesmo copo já calculado. */
export function sobraNoPreco(r: ResultadoCopo, preco: number): number {
  return preco * r.fator - r.custoTotal;
}

/** CMV % num preço qualquer. */
export function cmvNoPreco(r: ResultadoCopo, preco: number): number {
  return preco > 0 ? (r.custoCopo / preco) * 100 : 0;
}

/* ------------------------------------------------------------------ *
 *  Meta mensal (spec §3.3)
 * ------------------------------------------------------------------ */

export interface ResumoMeta {
  /** Média simples das sobras dos copos cadastrados, no preço sugerido. */
  sobraMedia: number;
  coposNecessarios: number | null;
  coposPorDia: number | null;
  /** Sem meta, ou com sobra média <= 0, não há conta possível. */
  possivel: boolean;
}

export function resumoMeta(
  resultados: ResultadoCopo[],
  metaMensal: number | null
): ResumoMeta {
  const sobras = resultados.map((r) => r.sobra).filter((s) => Number.isFinite(s));
  const sobraMedia =
    sobras.length > 0 ? sobras.reduce((a, b) => a + b, 0) / sobras.length : 0;

  if (metaMensal === null || metaMensal === undefined || metaMensal <= 0 || sobraMedia <= 0) {
    return { sobraMedia, coposNecessarios: null, coposPorDia: null, possivel: false };
  }

  const coposNecessarios = Math.ceil(metaMensal / sobraMedia);
  return {
    sobraMedia,
    coposNecessarios,
    coposPorDia: Math.ceil(coposNecessarios / 30),
    possivel: true,
  };
}

/* ------------------------------------------------------------------ *
 *  Simulador de desconto (spec §3.3)
 * ------------------------------------------------------------------ */

export type Situacao = "ganha" | "empata" | "perde";

export interface ResultadoDesconto {
  descontoPct: number;
  preco: number;
  sobra: number;
  situacao: Situacao;
}

/**
 * O preço com desconto é arredondado a centavos porque é um preço de
 * verdade: é o que o cliente paga e o que o iFood repassa.
 */
export function simularDesconto(r: ResultadoCopo, descontoPct: number): ResultadoDesconto {
  const d = Math.min(50, Math.max(0, descontoPct));
  const preco = emCentavos(r.precoSugerido * (1 - d / 100));
  const sobra = sobraNoPreco(r, preco);
  const situacao: Situacao = sobra > 0.01 ? "ganha" : sobra >= -0.01 ? "empata" : "perde";
  return { descontoPct: d, preco, sobra, situacao };
}

/* ------------------------------------------------------------------ *
 *  Faixas de CMV (config_app) — usado pelo selo de cada copo
 * ------------------------------------------------------------------ */

export type FaixaStatus = "ideal" | "atencao" | "acima" | null;

export interface FaixaCmv {
  tamanho: string;
  ideal: number;
  teto: number;
}

export function faixaStatus(cmv: number, faixa: FaixaCmv | undefined | null): FaixaStatus {
  if (!faixa) return null;
  if (cmv <= faixa.ideal) return "ideal";
  if (cmv <= faixa.teto) return "atencao";
  return "acima";
}

/** Acha a faixa cujo "tamanho" aparece no nome do copo (ex.: "Copo 300 ml"). */
export function faixaDoCopo(nomeCopo: string, faixas: FaixaCmv[]): FaixaCmv | undefined {
  const nome = nomeCopo.toLowerCase();
  return faixas.find((f) => nome.includes(f.tamanho.toLowerCase()));
}

/* ================================================================== *
 *  LEGADO — motor v1, ainda usado pelo /dashboard antigo.
 *  Sai na fase 6, quando o dashboard passa a usar calcularCopo().
 *  Não usar em código novo.
 * ================================================================== */

export interface ParamsLucro {
  cmv: number;
  precoVenda: number;
  modelo: ModeloEntrega;
  taxaPlataforma?: number;
  metaLucro?: number;
  taxaPropria?: number;
}

export interface ResultadoLucro {
  taxa: number;
  comissao: number;
  valorLiquido: number;
  lucroReal: number;
  precoEquilibrio: number;
  precoIdeal: number;
  margemPct: number | null;
}

/** @deprecated use calcularCopo() */
export function calcularLucro({
  cmv,
  precoVenda,
  modelo,
  taxaPlataforma = TAXA_PLATAFORMA_PADRAO,
  metaLucro = META_LUCRO_PADRAO,
  taxaPropria = TAXA_PROPRIA,
}: ParamsLucro): ResultadoLucro {
  const taxa = modelo === "propria" ? taxaPropria : taxaPlataforma;
  const fator = 1 - taxa / 100;
  const valorLiquido = precoVenda * fator;
  return {
    taxa,
    comissao: precoVenda - valorLiquido,
    valorLiquido,
    lucroReal: valorLiquido - cmv,
    precoEquilibrio: fator > 0 ? cmv / fator : NaN,
    precoIdeal: fator > 0 ? (cmv + metaLucro) / fator : NaN,
    margemPct: precoVenda > 0 ? ((valorLiquido - cmv) / precoVenda) * 100 : null,
  };
}
