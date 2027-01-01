/**
 * Cadastro do ingrediente pela COMPRA (Etapa 2C): "12 bananas por R$ 9,99,
 * renderam 900 g". Módulo puro: a tela só mostra o que sai daqui.
 *
 * O que é gravado: `quantidade_embalagem` + `unidade_medida` = o que dá para
 * USAR (0,9 kg); `compra_*` = o que veio da loja (12 un). O motor continua
 * lendo só o custo por unidade, então a perda entra uma vez.
 */

import { brl } from "./format";
import { textoNumero } from "./numero";
import { normalizarNome, unidadesSugeridas, type Categoria } from "./categorias";
import {
  comoUnidade,
  converter,
  custoDaPorcao,
  custoPorBase,
  dimensao,
  naMenorUnidade,
  type Base,
  type UnidadeCompra,
  type UnidadeMedida,
} from "./unidades";
import type { CadastroInsumo, InsumoSalvo } from "./sanidade";
import { quantidadeAproveitavel } from "./sanidade";

/** Como o ingrediente é medido no copo. */
export type Uso = "g" | "ml" | "un";

/** Opções de "Como você comprou?", na ordem da tela. */
export const FORMAS_COMPRA: { valor: UnidadeCompra; nome: string }[] = [
  { valor: "kg", nome: "kg" },
  { valor: "g", nome: "g" },
  { valor: "L", nome: "litro" },
  { valor: "ml", nome: "ml" },
  { valor: "un", nome: "unidade" },
  { valor: "duzia", nome: "dúzia" },
  { valor: "bandeja", nome: "bandeja" },
  { valor: "caixa", nome: "caixa" },
  { valor: "pacote", nome: "pacote" },
];

const PLURAL: Record<UnidadeCompra, [string, string]> = {
  kg: ["kg", "kg"],
  g: ["g", "g"],
  L: ["L", "L"],
  ml: ["ml", "ml"],
  un: ["unidade", "unidades"],
  duzia: ["dúzia", "dúzias"],
  bandeja: ["bandeja", "bandejas"],
  caixa: ["caixa", "caixas"],
  pacote: ["pacote", "pacotes"],
};

/** "12 unidades", "1 dúzia", "0,9 kg". */
export function textoMedida(quantidade: number, unidade: UnidadeCompra): string {
  return `${textoNumero(quantidade)} ${PLURAL[unidade][quantidade > 1 ? 1 : 0]}`;
}

/** kg/L viram g/ml quando o número fica menor que 1: "900 g", não "0,9 kg". */
export function medidaLegivel(quantidade: number, unidade: UnidadeMedida): { quantidade: number; unidade: UnidadeMedida } {
  if (quantidade >= 1 || (unidade !== "kg" && unidade !== "L")) return { quantidade, unidade };
  return { quantidade: arredondar(naMenorUnidade(quantidade, unidade)), unidade: unidade === "kg" ? "g" : "ml" };
}

/** O banco guarda 4 casas; a tela mostra e confere o que vai ser gravado. */
function arredondar(n: number): number {
  return Math.round(n * 10000) / 10000;
}

/* ------------------------------------------------------------------ */
/* Como é medido no copo                                               */
/* ------------------------------------------------------------------ */

export function usosPossiveis(compra: UnidadeCompra): Uso[] {
  const d = dimensao(compra);
  if (d === "massa") return ["g"];
  if (d === "volume") return ["ml", "g"];
  return ["un", "g", "ml"];
}

/** Uso que já vem marcado. null = o lojista escolhe. */
export function usoSugerido(categoria: Categoria | null, compra: UnidadeCompra): Uso | null {
  const possiveis = usosPossiveis(compra);
  if (possiveis.length === 1) return possiveis[0];
  const ficha = unidadesSugeridas(categoria)?.ficha;
  return ficha && possiveis.includes(ficha) ? ficha : null;
}

export function usoDe(unidade: string): Uso {
  const d = dimensao(comoUnidade(unidade));
  return d === "massa" ? "g" : d === "volume" ? "ml" : "un";
}

/**
 * Unidade que vai para o banco. Quem já estava em g continua em g: assim a
 * quantidade gravada nos copos não precisa de conversão nenhuma.
 */
export function unidadeGravada(uso: Uso, original?: string | null): UnidadeMedida {
  if (original && usoDe(original) === uso) return comoUnidade(original);
  return uso === "g" ? "kg" : uso === "ml" ? "L" : "un";
}

/* ------------------------------------------------------------------ */
/* Quanto rendeu                                                       */
/* ------------------------------------------------------------------ */

export interface PerguntaRendimento {
  texto: string;
  ajuda: string;
  obrigatoria: boolean;
  unidades: UnidadeMedida[];
}

/** Só pergunta quando a compra não vira a medida do copo sozinha, ou é fruta. */
export function perguntaRendimento(
  categoria: Categoria | null,
  compra: { quantidade: number | null; unidade: UnidadeCompra },
  uso: Uso,
  copo = "o copo"
): PerguntaRendimento | null {
  const q = compra.quantidade ?? 1;
  const total = q > 1 ? `Some tudo: ${textoMedida(q, compra.unidade)}.` : "";
  const conv = converter(1, compra.unidade, unidadeGravada(uso));
  const fruta = categoria === "fruta";

  if (conv.ok) {
    if (uso === "g" && categoria === "grao") {
      return { texto: "Quanto rende depois de cozido?", ajuda: "Pese pronto. Se você mede cru, deixe em branco.", obrigatoria: false, unidades: ["kg", "g"] };
    }
    if (uso === "g" && categoria === "carne") {
      return { texto: "Quanto sobra depois de pronta?", ajuda: "Pese depois de cozinhar. Se você mede crua, deixe em branco.", obrigatoria: false, unidades: ["g", "kg"] };
    }
    if (!fruta || uso !== "g") return null;
    return {
      texto: "Quanto rendeu, já sem casca?",
      ajuda: "Se você usa a fruta inteira, deixe em branco.",
      obrigatoria: false,
      unidades: ["g", "kg"],
    };
  }
  if (conv.motivo === "precisa_peso") {
    return {
      texto: fruta ? "Quanto rendeu, já sem casca?" : "Quanto pesa?",
      ajuda: [total, fruta ? `Pese só o que vai para ${copo}.` : "Sem a embalagem."].filter(Boolean).join(" "),
      obrigatoria: true,
      unidades: dimensao(compra.unidade) === "volume" ? ["kg", "g"] : ["g", "kg"],
    };
  }
  if (conv.motivo === "precisa_unidades") {
    return { texto: "Quantas unidades vêm?", ajuda: total || "Está escrito na embalagem.", obrigatoria: true, unidades: ["un"] };
  }
  if (conv.motivo === "precisa_volume") {
    return { texto: "Quanto vem dentro?", ajuda: total || "Está escrito na embalagem.", obrigatoria: true, unidades: ["ml", "L"] };
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Pesos médios                                                        */
/* ------------------------------------------------------------------ */

/** Peso médio de UMA unidade, já sem casca. Só entram os validados pela Locus. */
export interface PesoMedio {
  item: string;
  gramas: number;
}

export const PESOS_MEDIOS_PADRAO: PesoMedio[] = [{ item: "banana", gramas: 75 }];

/** Lê config_app.pesos_medios. Linha inválida sai; ausente cai no padrão. */
export function mesclarPesos(valor: unknown): PesoMedio[] {
  if (!Array.isArray(valor)) return PESOS_MEDIOS_PADRAO;
  const boas: PesoMedio[] = [];
  for (const v of valor) {
    if (!v || typeof v !== "object") continue;
    const { item, gramas } = v as Record<string, unknown>;
    const nome = typeof item === "string" ? normalizarNome(item) : "";
    const g = Number(gramas);
    if (nome && Number.isFinite(g) && g > 0 && !boas.some((b) => b.item === nome)) boas.push({ item: nome, gramas: g });
  }
  return boas;
}

/** Estimativa para quem comprou por unidade ou dúzia e não tem balança. */
export function estimarPeso(
  nome: string,
  compra: { quantidade: number | null; unidade: UnidadeCompra },
  pesos: PesoMedio[]
): { item: string; gramas: number; total: number } | null {
  if (dimensao(compra.unidade) !== "contagem") return null;
  const unidades = converter(compra.quantidade, compra.unidade, "un");
  if (!unidades.ok) return null;
  const n = ` ${normalizarNome(nome)}`;
  const p = pesos.find((x) => n.includes(` ${x.item}`));
  return p ? { ...p, total: arredondar(unidades.valor * p.gramas) } : null;
}

/* ------------------------------------------------------------------ */
/* O que vai para o banco                                              */
/* ------------------------------------------------------------------ */

export interface LinhaInsumo extends InsumoSalvo {
  preco_pago: number;
  quantidade_embalagem: number;
  unidade_medida: string;
  categoria: string | null;
  compra_quantidade: number;
  compra_unidade: UnidadeCompra;
  rendimento_origem: "medido" | "estimado" | null;
}

/** Cadastro completo -> colunas. null se a conversão ainda não fecha. */
export function paraLinha(c: CadastroInsumo): LinhaInsumo | null {
  const util = quantidadeAproveitavel(c);
  if (!util.ok || c.preco === null || c.compra.quantidade === null) return null;
  const quantidade = arredondar(util.valor);
  if (quantidade <= 0) return null;
  return {
    nome: c.nome.trim(),
    preco_pago: Math.round(c.preco * 100) / 100,
    quantidade_embalagem: quantidade,
    unidade_medida: c.unidadeUso,
    categoria: c.categoria === null ? "outro" : c.categoria ?? null,
    compra_quantidade: arredondar(c.compra.quantidade),
    compra_unidade: c.compra.unidade,
    rendimento_origem: c.rendimento ? c.rendimentoOrigem ?? "medido" : null,
  };
}

/* ------------------------------------------------------------------ */
/* Copos que já usam o ingrediente                                     */
/* ------------------------------------------------------------------ */

/**
 * Ingrediente em uso que muda de medida (unidade -> grama): quanto daria em
 * cada copo, pela mesma proporção da compra. 12 bananas = 900 g, então 1
 * banana no copo = 75 g. null quando a compra não diz (o lojista digita).
 */
export function sugerirNoCopo(quantidadeAntiga: number, unidadeAntiga: string, linha: LinhaInsumo): number | null {
  const antiga = comoUnidade(unidadeAntiga);
  const comprado = converter(linha.compra_quantidade, linha.compra_unidade, antiga);
  if (!comprado.ok) return null;
  const util = naMenorUnidade(linha.quantidade_embalagem, comoUnidade(linha.unidade_medida));
  return Math.round((quantidadeAntiga / comprado.valor) * util * 10) / 10;
}

/* ------------------------------------------------------------------ */
/* A conta, em palavras                                                */
/* ------------------------------------------------------------------ */

const CADA: Record<Base, string> = { kg: "o quilo", L: "o litro", un: "cada" };
const PORCAO = 30;

/** "12 bananas", "10 L de Açaí", "1 pacote de Copo 300 ml". */
function textoCompra(nome: string, quantidade: number, unidade: UnidadeCompra, categoria: Categoria | null): string {
  const n = nome.trim();
  // Plural só do que é seguro: uma palavra terminada em vogal ("banana"; "limão" fica de fora).
  if (unidade === "un" && categoria === "fruta" && /^[a-zà-ú]*[aeiou]$/i.test(n) && !/ão$/i.test(n)) {
    return `${textoNumero(quantidade)} ${n.toLowerCase()}${quantidade > 1 ? "s" : ""}`;
  }
  return `${textoMedida(quantidade, unidade)} de ${n}`;
}

export interface ResumoCompra {
  comprou: string;
  /** "900 g sem casca", "8,5 kg", "50 unidades". null = usa tudo como veio. */
  rendeu: string | null;
  estimado: boolean;
  preco: string;
  divisao: string;
  resultado: string;
  /** Exemplo de porção; null para item inteiro. */
  porcao: { quantidade: string; custo: string } | null;
}

/** "R$ 11,10 o quilo", "R$ 0,90 cada". null quando não dá para calcular. */
export function custoLegivel(preco: number, quantidade: number, unidade: string): string | null {
  const c = custoPorBase(Number(preco), Number(quantidade), comoUnidade(unidade));
  return c ? `${brl(c.valor)} ${CADA[c.por]}` : null;
}

/** As frases da confirmação, com os valores que vão ser gravados. */
export function resumoCompra(l: LinhaInsumo, categoria: Categoria | null): ResumoCompra {
  const unidade = comoUnidade(l.unidade_medida);
  const custo = custoPorBase(l.preco_pago, l.quantidade_embalagem, unidade)!;
  const naBase = converter(l.quantidade_embalagem, unidade, custo.por);
  const legivel = medidaLegivel(l.quantidade_embalagem, unidade);
  const usoPorcao = custo.por === "kg" ? "g" : "ml";
  const porcao = custo.por === "un" ? null : custoDaPorcao(custo, PORCAO, usoPorcao);
  return {
    comprou: textoCompra(l.nome, l.compra_quantidade, l.compra_unidade, categoria),
    rendeu: l.rendimento_origem
      ? textoMedida(legivel.quantidade, legivel.unidade) + (categoria === "fruta" ? " sem casca" : categoria === "grao" || categoria === "carne" ? " já no ponto" : "")
      : null,
    estimado: l.rendimento_origem === "estimado",
    preco: brl(l.preco_pago),
    divisao: `${brl(l.preco_pago)} ÷ ${textoMedida(naBase.ok ? naBase.valor : l.quantidade_embalagem, custo.por)}`,
    resultado: `${brl(custo.valor)} ${CADA[custo.por]}`,
    porcao: porcao === null ? null : { quantidade: `${PORCAO} ${usoPorcao}`, custo: brl(porcao) },
  };
}

/** "R$ 17,00 ÷ 17 porções de 100 g = R$ 1,00 cada", ao lado do preço na lista. */
export function contaDaLista(i: { preco_pago: number; quantidade_embalagem: number; unidade_medida: string }): string | null {
  const unidade = comoUnidade(i.unidade_medida);
  const total = naMenorUnidade(Number(i.quantidade_embalagem), unidade);
  if (!(total > 0) || !(Number(i.preco_pago) > 0)) return null;
  const uso = usoDe(unidade);
  const partes = uso === "un" ? total : total / 100;
  const nome = uso === "un" ? (partes > 1 ? "unidades" : "unidade") : `${partes > 1 ? "porções" : "porção"} de 100 ${uso}`;
  const quantas = partes.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
  return `${brl(Number(i.preco_pago))} ÷ ${quantas} ${nome} = ${brl(Number(i.preco_pago) / partes)} cada`;
}

/** Linha pequena da lista: o que veio da loja e quanto rendeu. */
export function textoCompraSalva(i: InsumoSalvo): string {
  const unidade = comoUnidade(i.unidade_medida);
  const util = Number(i.quantidade_embalagem);
  if (!i.compra_quantidade || !i.compra_unidade) {
    return `${textoNumero(util)} ${i.unidade_medida}${i.como_compra ? ` · ${i.como_compra}` : ""}`;
  }
  const comprou = textoMedida(Number(i.compra_quantidade), i.compra_unidade as UnidadeCompra);
  if (!i.rendimento_origem) return comprou;
  const l = medidaLegivel(util, unidade);
  return `${comprou} · dá para usar ${textoMedida(l.quantidade, l.unidade)}`;
}
