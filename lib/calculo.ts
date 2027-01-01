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
 *   entrega         = custo de entrega por pedido / itens por pedido (só 99Food com entrega da 99)
 *   precoIdealBruto = (custoTotal + entrega + meta) / fator
 *   precoTabela     = arredondar90(precoIdealBruto / (1 − desconto habitual)): o que se digita no app
 *   precoSugerido   = precoTabela com o desconto: o que o cliente paga (sem desconto, os dois são iguais)
 *   sobra(p)        = p × fator − custoTotal − entrega
 *   cmvPct(p)       = custoCopo / p × 100
 *   piso            = (custoTotal + entrega) / fator
 *
 * O CMV é ingredientes + acompanhamentos grátis + embalagem. São duas
 * regras, escolhidas por loja (`regraCmv`); taxa, aluguel e lucro só entram
 * no preço, nunca no CMV.
 *
 *   regra 1 (a de sempre): custoCopo acima, contando os N adicionais mais caros
 *   regra 2:
 *     porcao(i)  = quantidade × custoUnitario × (1 + folga, se for comida em g ou ml)
 *     adicionais = Σ porcao("quase sempre") + média(porcao dos demais) × vagas restantes
 *     custoCopo  = Σ porcao(base) + adicionais
 *     piorCaso   = Σ porcao(base) + as N porções mais caras
 *
 * Folga é a mão pesada na hora de servir. Casca e perda de preparo já estão
 * no rendimento do ingrediente; embalagem e item por unidade não têm folga.
 *
 * Tudo em ponto flutuante completo. Arredondar SÓ na exibição.
 */

export const TAXA_PROPRIA = 15.5;
export const TAXA_PLATAFORMA_PADRAO = 30.0;
export const FOLGA_PADRAO_PCT = 10;
export const META_LUCRO_PADRAO = 4.0;
/** Teto do desconto, no simulador e no desconto habitual, em %. */
export const DESCONTO_MAXIMO = 50;

export type ModeloEntrega = "propria" | "plataforma";
export type RegraCmv = 1 | 2;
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

/**
 * Arredonda para centavos (meio centavo sobe) — usar só onde o valor É um
 * preço de verdade.
 *
 * A normalização antes do round existe pelo mesmo motivo do arredondar90:
 * 20,90 × 0,85 dá 17.764999999999997 em ponto flutuante, e um round direto
 * entregaria R$ 17,76 em vez de R$ 17,77 — um centavo a menos no preço e
 * na sobra que a tela mostra.
 */
export function emCentavos(p: number): number {
  return Math.round(Number((p * 100).toFixed(6))) / 100;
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
  /** Embalagem: não leva folga na regra 2, mesmo se for medida em g ou ml. */
  embalagem?: boolean;
}

export interface ItemFichaCalc {
  insumoId: string;
  /** Quantidade na unidade-base do insumo. */
  quantidade: number;
  tipo: TipoItem;
  /** Adicional que "quase todo mundo pega" (regra 2). */
  quaseSempre?: boolean;
}

export interface FichaCalc {
  id: string;
  nome: string;
  tamanhoMl?: number | null;
  itens: ItemFichaCalc[];
  /** Quantos adicionais grátis o cliente pode escolher (0–10). */
  adicionaisGratisMax: number;
  /** Quantos o cliente costuma pegar (regra 2); null/ausente = o máximo. */
  adicionaisMediaQtd?: number | null;
  /** O cliente pode repetir o mesmo adicional? (regra 2, pior caso) */
  adicionalRepete?: boolean;
  /** Combo: outros itens do cardápio que vão junto. `ficha` null = o item não existe mais. */
  produtos?: { id: string; quantidade: number; ficha: FichaCalc | null }[];
  /** Os itens de `produtos`: somam (combo, o padrão) ou vale o mais caro (pizza meio a meio). */
  regraCombo?: "soma" | "mais_caro";
  /** Override da meta de lucro da loja, em R$, só para este copo. */
  metaLucro?: number | null;
  /** Preço que o lojista cobra HOJE (para comparar com o sugerido). */
  precoVenda?: number | null;
}

export interface LojaCalc {
  modeloEntrega: ModeloEntrega;
  taxaPlataforma: number;
  /**
   * Taxa total do app escolhido em "Minha loja" (iFood, 99Food, Keeta), em
   * %. Quando existe, vale ela; null/ausente = a regra antiga abaixo.
   */
  taxaApp?: number | null;
  /** Entrega cobrada da loja, já dividida pelos itens do pedido, em R$. */
  entregaPorItem?: number;
  /** Desconto que a loja costuma dar neste lugar, em %. */
  descontoPct?: number;
  metaLucro: number;
  /** Ausente = 1. */
  regraCmv?: RegraCmv;
  folgaPct: number;
  gastoFixoMes: number;
  coposMes: number | null;
  metaMensal: number | null;
}

/* ------------------------------------------------------------------ *
 *  Taxa da plataforma
 * ------------------------------------------------------------------ */

/**
 * A taxa do app escolhido, se houver. Sem ela (contas de antes da escolha
 * de app): entrega própria tem taxa fixa e a digitada vale para plataforma.
 */
export function taxaEntrega(
  loja: Pick<LojaCalc, "modeloEntrega" | "taxaPlataforma" | "taxaApp">
): number {
  if (typeof loja.taxaApp === "number" && Number.isFinite(loja.taxaApp)) return loja.taxaApp;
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
   * Só para adicional grátis: este entrou inteiro na conta? Regra 1: está
   * entre os N mais caros. Regra 2: está marcado "quase sempre" (os demais
   * entram pela média). Em item base é sempre true.
   */
  contado: boolean;
  /** Insumo apagado — não deveria acontecer, mas a tela não pode quebrar. */
  orfao: boolean;
  /** Linha de combo: é outro item do cardápio, com a folga dele já dentro. */
  combo?: boolean;
}

export interface ResultadoCopo {
  fichaId: string;
  nome: string;
  tamanhoMl: number | null;

  taxa: number;
  fator: number;
  /** Parte deste copo na entrega que o app cobra da loja, em R$. */
  entrega: number;

  /** Σ dos itens que sempre vão no copo. */
  custoBase: number;
  /** Os adicionais grátis, SEM folga: os N mais caros (regra 1) ou o consumo estimado (regra 2). */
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

  /**
   * Regra 2: o cliente pegou os adicionais mais caros. `custoCopo` com folga
   * e `sobra` no preço sugerido (negativa = prejuízo). null na regra 1, que
   * já conta os mais caros.
   */
  piorCaso: { custoCopo: number; sobra: number } | null;

  metaLucro: number;
  /** Override por ficha em uso? */
  metaPropria: boolean;

  precoIdealBruto: number;
  /** Desconto habitual do lugar, em % (0 = sem promoção). */
  descontoPct: number;
  /** O preço para digitar no cardápio. */
  precoTabela: number;
  /**
   * O que o cliente paga: a tabela já com o desconto. Sobra, CMV e divisão do
   * preço são sobre ele. Sem desconto, é o próprio preço da tabela.
   */
  precoSugerido: number;
  /** Quanto sobra no bolso no preço sugerido. */
  sobra: number;
  margemPct: number;
  cmvPct: number;
  /** Abaixo disso, cada venda dá prejuízo. */
  piso: number;

  /** Preço de tabela de hoje, se houver. */
  precoVenda: number | null;
  /** precoVenda − precoTabela (negativo = está vendendo barato). */
  diferencaDoSugerido: number | null;
  sobraAtual: number | null;

  itensBase: LinhaItem[];
  adicionais: LinhaItem[];
  /** Combo ou sabores: todos. No meio a meio só o mais caro está em `itensBase`. */
  juntos: LinhaItem[];
  regraCmv: RegraCmv;
  /** Quantos adicionais grátis o preço considera (regra 2: pode ter casa decimal). */
  adicionaisContados: number;
  adicionaisGratisMax: number;
  /**
   * Algum item aponta para um ingrediente que não existe mais. Esse item
   * entraria como custo ZERO e o preço sairia baixo demais, então o
   * produto não tem preço sugerido: as telas mostram "conta incompleta".
   */
  incompleto: boolean;
  /** O lucro desejado passa de LUCRO_ALTO_VEZES o custo total (lib/lucro.ts pergunta). */
  lucroAlto: boolean;
}

export const LUCRO_ALTO_VEZES = 2;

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

/**
 * Combo: cada item junto entra pelo custo DELE, calculado pelo mesmo motor
 * (adicionais, folga e tudo). Combo dentro de combo não existe; se aparecer,
 * a conta fica incompleta em vez de sair baixa.
 *
 * Meio a meio: o cliente mistura os sabores que quiser, e meia de cada custa no
 * máximo o que custa a inteira mais cara. Contar só ela cobre qualquer mistura.
 */
function linhasDoCombo(
  produtos: NonNullable<FichaCalc["produtos"]>,
  regra: FichaCalc["regraCombo"],
  calcular: (f: FichaCalc) => ResultadoCopo
): { linhas: LinhaItem[]; contadas: LinhaItem[]; custo: number; pior: number } {
  const prontos = produtos.map(({ id, quantidade: vao, ficha }) => {
    const quantidade = regra === "mais_caro" ? 1 : vao;
    const r = ficha && !ficha.produtos?.length ? calcular(ficha) : null;
    const custoUnitario = r?.custoCopo ?? 0;
    const linha: LinhaItem = {
      insumoId: id,
      nome: ficha?.nome ?? "Item removido",
      quantidade,
      unidadeBase: "un",
      custoUnitario,
      custo: quantidade * custoUnitario,
      pctDoCusto: 0,
      contado: true,
      orfao: r === null || r.incompleto,
      combo: true,
    };
    return { linha, pior: quantidade * (r?.piorCaso?.custoCopo ?? custoUnitario) };
  });
  const linhas = prontos.map((p) => p.linha);
  if (regra === "mais_caro" && linhas.length > 0) {
    const maior = linhas.reduce((a, l) => (l.custo > a.custo ? l : a));
    for (const l of linhas) l.contado = l === maior;
    return { linhas, contadas: [maior], custo: maior.custo, pior: Math.max(...prontos.map((p) => p.pior)) };
  }
  return { linhas, contadas: linhas, custo: somar(linhas.map((l) => l.custo)), pior: somar(prontos.map((p) => p.pior)) };
}

interface CustoDoCopo {
  /** Sem folga. */
  custoAdicionais: number;
  /** Base + adicionais, com folga. */
  custoCopo: number;
  adicionaisContados: number;
  /** Com folga; null = a própria conta já é o pior caso. */
  custoPior: number | null;
}

const somar = (v: number[]) => v.reduce((a, x) => a + x, 0);

/**
 * REGRA 1. O cliente escolhe N, e ele escolhe os melhores: contar os N MAIS
 * CAROS faz o preço aguentar qualquer combinação. A folga vai sobre tudo,
 * inclusive a embalagem. Contas que já existiam dependem deste resultado:
 * não mexer.
 */
function custoPelosMaisCaros(
  max: number,
  custoBase: number,
  adicionais: LinhaItem[],
  folgaPct: number
): CustoDoCopo {
  const n = Math.min(max, adicionais.length);
  for (let k = 0; k < n; k++) adicionais[k].contado = true;
  const custoAdicionais = somar(adicionais.filter((l) => l.contado).map((l) => l.custo));
  return {
    custoAdicionais,
    custoCopo: (custoBase + custoAdicionais) * (1 + folgaPct / 100),
    adicionaisContados: n,
    custoPior: null,
  };
}

/**
 * REGRA 2. Conta o que o cliente costuma pegar: inteiro o que "quase todo
 * mundo pega", e a média dos demais nas vagas que sobram. O pior caso vai
 * junto, porque a estimativa é do lojista e pode errar.
 */
function custoPeloConsumo(
  ficha: FichaCalc,
  max: number,
  itensBase: LinhaItem[],
  adicionais: LinhaItem[],
  porId: Map<string, InsumoCalc>,
  folgaPct: number
): CustoDoCopo {
  const fator = (l: LinhaItem) =>
    l.unidadeBase !== "un" && !porId.get(l.insumoId)?.embalagem ? 1 + folgaPct / 100 : 1;
  const porcao = (l: LinhaItem) => l.custo * fator(l);
  const base = somar(itensBase.map(porcao));

  const repete = ficha.adicionalRepete === true;
  // Sem repetir, ninguém pega mais do que existe na lista.
  const teto = adicionais.length === 0 ? 0 : repete ? max : Math.min(max, adicionais.length);
  const media = ficha.adicionaisMediaQtd;
  const pega = Math.min(teto, typeof media === "number" && media >= 0 ? media : teto);

  const marcados = new Set(ficha.itens.filter((i) => i.tipo === "adicional_gratis" && i.quaseSempre).map((i) => i.insumoId));
  const sempre = adicionais.filter((l) => marcados.has(l.insumoId));
  const demais = adicionais.filter((l) => !marcados.has(l.insumoId));
  if (pega > 0) for (const l of sempre) l.contado = true;

  // Peso de cada linha: quantas porções dela entram, em média.
  const vagas = Math.max(0, pega - sempre.length);
  const pesoSempre =
    sempre.length === 0
      ? 0
      : pega < sempre.length
        ? pega / sempre.length // marcou mais do que cabe: divide as vagas entre eles
        : demais.length === 0
          ? pega / sempre.length // só há marcados e pode repetir
          : 1;
  const pesoDemais = demais.length > 0 ? vagas / demais.length : 0;
  const consumo = (f: (l: LinhaItem) => number) =>
    somar(sempre.map(f)) * pesoSempre + somar(demais.map(f)) * pesoDemais;

  const caras = adicionais.map(porcao).sort((a, b) => b - a);
  const pior = repete ? (caras[0] ?? 0) * teto : somar(caras.slice(0, teto));

  return {
    custoAdicionais: consumo((l) => l.custo),
    custoCopo: base + consumo(porcao),
    adicionaisContados: pega,
    custoPior: base + pior,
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
  const proprios = ficha.itens
    .filter((i) => i.tipo === "base")
    .map((i) => linha(i, porId.get(i.insumoId), true));
  const custoProprio = proprios.reduce((acc, l) => acc + l.custo, 0);
  const combo = linhasDoCombo(ficha.produtos ?? [], ficha.regraCombo, (f) => calcularCopo(f, porId, loja));
  const itensBase = [...proprios, ...combo.contadas];
  const custoBase = custoProprio + combo.custo;

  // 2) Adicionais grátis, do mais caro para o mais barato.
  const max = Math.max(0, Math.trunc(ficha.adicionaisGratisMax ?? 0));
  const adicionais = ficha.itens
    .filter((i) => i.tipo === "adicional_gratis")
    .map((i) => linha(i, porId.get(i.insumoId), false))
    .sort((a, b) => b.custo - a.custo);

  // 3) Folga: a mão pesada na hora de servir.
  const folgaPct = Math.max(0, loja.folgaPct ?? 0);
  const regraCmv: RegraCmv = loja.regraCmv === 2 ? 2 : 1;
  const conta =
    regraCmv === 2
      ? custoPeloConsumo(ficha, max, proprios, adicionais, porId, folgaPct)
      : custoPelosMaisCaros(max, custoProprio, adicionais, folgaPct);
  const { custoAdicionais, adicionaisContados } = conta;
  // A folga do item junto já está dentro do custo dele: não soma de novo.
  const custoCopo = conta.custoCopo + combo.custo;
  const custoPior = conta.custoPior === null ? null : conta.custoPior + combo.pior;
  const custoIngredientes = custoBase + custoAdicionais;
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

  const entrega = Math.max(0, loja.entregaPorItem ?? 0);
  const precoIdealBruto = fator > 0 ? (custoTotal + entrega + metaLucro) / fator : NaN;
  const descontoPct = Math.min(DESCONTO_MAXIMO, Math.max(0, loja.descontoPct ?? 0));
  const pago = 1 - descontoPct / 100;
  const precoTabela = arredondar90(precoIdealBruto / pago);
  const precoSugerido = descontoPct > 0 ? emCentavos(precoTabela * pago) : precoTabela;
  const piso = fator > 0 ? (custoTotal + entrega) / fator : NaN;

  const sobra = precoSugerido * fator - custoTotal - entrega;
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
    entrega,
    custoBase,
    custoAdicionais,
    custoIngredientes,
    folga,
    folgaPct,
    custoCopo,
    fixoPorCopo,
    custoTotal,
    piorCaso:
      custoPior === null
        ? null
        : {
            custoCopo: custoPior,
            sobra: precoSugerido * fator - custoPior - fixoPorCopo - entrega,
          },
    metaLucro,
    metaPropria,
    precoIdealBruto,
    descontoPct,
    precoTabela,
    precoSugerido,
    sobra,
    margemPct,
    cmvPct,
    piso,
    precoVenda,
    diferencaDoSugerido: precoVenda === null ? null : precoVenda - precoTabela,
    sobraAtual: precoVenda === null ? null : precoVenda * pago * fator - custoTotal - entrega,
    itensBase,
    adicionais,
    juntos: combo.linhas,
    regraCmv,
    adicionaisContados,
    adicionaisGratisMax: max,
    incompleto: [...itensBase, ...adicionais, ...combo.linhas].some((l) => l.orfao),
    lucroAlto: custoTotal > 0 && metaLucro > custoTotal * LUCRO_ALTO_VEZES,
  };
}

/* ------------------------------------------------------------------ *
 *  O preço cobrado hoje
 * ------------------------------------------------------------------ */

export type SituacaoPreco = "sem_preco" | "prejuizo" | "abaixo" | "cobre";

/**
 * Compara com o preço ideal BRUTO, e não com o sugerido: quem cobra
 * R$ 20,50 e precisa de R$ 20,42 já ganha o que quer. Mandar subir para
 * R$ 20,90 seria pedir por causa do arredondamento.
 */
export function situacaoDoPreco(r: ResultadoCopo): SituacaoPreco {
  if (r.precoVenda === null || r.sobraAtual === null || r.incompleto) return "sem_preco";
  if (r.precoVenda * (1 - r.descontoPct / 100) >= r.precoIdealBruto - 0.005) return "cobre";
  return r.sobraAtual < -0.005 ? "prejuizo" : "abaixo";
}

/** Para onde vai cada real do preço sugerido. As quatro partes somam o preço. */
export function divisaoDoPreco(r: ResultadoCopo): { copo: number; loja: number; app: number; voce: number } {
  const v = Object.fromEntries(contaDaVenda(r).map((p) => [p.chave, p.valor]));
  return { copo: v.copo ?? 0, loja: v.loja ?? 0, app: (v.taxa ?? 0) + (v.entrega ?? 0), voce: v.sobra };
}

/**
 * Partes em centavos que SOMAM o total mostrado. Arredondar cada uma por si
 * pode faltar ou passar 1 centavo; a diferença vai para a parte `ajuste`.
 */
export function fecharCentavos(partes: number[], total: number, ajuste: number): number[] {
  const c = partes.map((v) => Math.round(emCentavos(v) * 100));
  c[ajuste] += Math.round(emCentavos(total) * 100) - c.reduce((a, v) => a + v, 0);
  return c.map((v) => v / 100);
}

/** Como os adicionais grátis entraram na conta, em palavras. */
export function textoAdicionais(r: ResultadoCopo): string {
  const n = r.adicionaisContados;
  if (r.adicionaisGratisMax === 0) return "limite em zero: nenhum entra na conta";
  if (r.regraCmv === 1) return `até ${r.adicionaisGratisMax}, contando ${n === 1 ? "o mais caro" : `os ${n} mais caros`}`;
  const inteiros = r.adicionais.filter((l) => l.contado).length;
  const quantos = `${n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} por copo`;
  if (inteiros === 0) return `${quantos}, pela média`;
  return inteiros >= n || inteiros === r.adicionais.length
    ? `${quantos}, dos que quase todo mundo pega`
    : `${quantos}: ${inteiros === 1 ? "o que quase todo mundo pega" : `os ${inteiros} que quase todo mundo pega`} e a média dos outros`;
}

export interface ParteDoPreco {
  chave: "copo" | "loja" | "taxa" | "entrega" | "sobra";
  valor: number;
}

/** Para onde vai cada venda no preço sugerido. As partes somam o preço exato. */
export function contaDaVenda(r: ResultadoCopo): ParteDoPreco[] {
  const taxa = r.precoSugerido * (1 - r.fator);
  // Custo e sobra aparecem em outros lugares da tela: quem absorve o centavo é a taxa.
  const v = fecharCentavos(
    [r.custoCopo, r.fixoPorCopo, taxa, r.entrega, r.sobra],
    r.precoSugerido,
    taxa > 0 ? 2 : r.fixoPorCopo > 0 ? 1 : 4
  );
  const chaves: ParteDoPreco["chave"][] = ["copo", "loja", "taxa", "entrega", "sobra"];
  return chaves.map((chave, k) => ({ chave, valor: v[k] })).filter((p) => p.valor !== 0 || p.chave === "sobra");
}

/** O custo do copo, linha a linha. Base + adicionais + folga somam o custo exato. */
export function contaDoCusto(r: ResultadoCopo): { base: number[]; adicionais: number; folga: number } {
  const partes = [...r.itensBase.map((l) => l.custo), r.custoAdicionais, r.folga];
  const n = partes.length;
  const maior = partes.indexOf(Math.max(...partes));
  const v = fecharCentavos(partes, r.custoCopo, r.folga > 0 ? n - 1 : maior);
  return { base: v.slice(0, n - 2), adicionais: v[n - 2], folga: v[n - 1] };
}

/** Quanto sobra num preço qualquer, para o mesmo copo já calculado. */
export function sobraNoPreco(r: ResultadoCopo, preco: number): number {
  return preco * r.fator - r.custoTotal - r.entrega;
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
  /** Sobra + a parte dos gastos fixos: o que cada copo põe no caixa do mês. */
  contribuicaoMedia: number;
  coposNecessarios: number | null;
  coposPorDia: number | null;
  /** Sem meta, ou com sobra média <= 0, não há conta possível. */
  possivel: boolean;
}

/**
 * Quantos copos no mês para tirar `metaMensal` E pagar os gastos fixos.
 *
 * O rateio (`fixoPorCopo`) supõe a estimativa de copos do lojista. Dividir a
 * meta só pela sobra cobrava o aluguel de novo a cada copo ALÉM da
 * estimativa, e pedia copos demais (562 no exemplo de referência; o certo é
 * 518). Aqui o gasto entra uma vez, inteiro, e cada copo contribui com a
 * sobra mais a parte dele.
 */
export function resumoMeta(
  resultados: ResultadoCopo[],
  metaMensal: number | null,
  gastoFixoMes: number
): ResumoMeta {
  // Produto com conta incompleta não tem preço confiável: fica de fora.
  const validos = resultados.filter((r) => !r.incompleto && Number.isFinite(r.sobra));
  const media = (f: (r: ResultadoCopo) => number) =>
    validos.length > 0 ? validos.reduce((a, r) => a + f(r), 0) / validos.length : 0;
  const sobraMedia = media((r) => r.sobra);
  const contribuicaoMedia = media((r) => r.sobra + r.fixoPorCopo);

  if (metaMensal === null || metaMensal === undefined || metaMensal <= 0 || contribuicaoMedia <= 0) {
    return { sobraMedia, contribuicaoMedia, coposNecessarios: null, coposPorDia: null, possivel: false };
  }

  const coposNecessarios = Math.ceil((metaMensal + Math.max(0, gastoFixoMes)) / contribuicaoMedia);
  return {
    sobraMedia,
    contribuicaoMedia,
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
  const d = Math.min(DESCONTO_MAXIMO, Math.max(0, descontoPct));
  const preco = emCentavos(r.precoTabela * (1 - d / 100));
  const sobra = sobraNoPreco(r, preco);
  const situacao: Situacao = sobra > 0.01 ? "ganha" : sobra >= -0.01 ? "empata" : "perde";
  return { descontoPct: d, preco, sobra, situacao };
}

/* ------------------------------------------------------------------ *
 *  Faixas de CMV por tamanho de copo (chave `faixas_cmv` de config_app).
 *
 *  A v1 usava estas faixas como semáforo: custo até R$ 4,50 no copo de
 *  300 ml era "ideal", acima de R$ 6,00 era "acima do teto". O selo saiu
 *  do app porque o instrumento era errado — uma faixa fixa em reais não
 *  sabe por quanto a loja vende nem quanto ela gasta, então acusava
 *  problema em quem vendia caro e silenciava em quem vendia barato.
 *  Quem responde isso agora é a sobra e o piso, que olham o preço.
 *
 *  O tipo fica porque a chave continua no banco e lib/config.ts a lê.
 * ------------------------------------------------------------------ */

export interface FaixaCmv {
  tamanho: string;
  ideal: number;
  teto: number;
}


