/**
 * Unidades e conversões do cadastro (Etapa 2B). Regras puras, sem tela.
 *
 * - kg ↔ g e L ↔ ml: automático.
 * - dúzia → unidade: automático (12).
 * - unidade, dúzia, bandeja, caixa, pacote → kg/g: só com o PESO informado.
 * - bandeja, caixa, pacote → unidade: só dizendo QUANTAS unidades vêm.
 * - unidade, dúzia, bandeja, caixa, pacote → L/ml: só dizendo QUANTO vem.
 * - L/ml → kg/g: só com o PESO informado (uma caixa de 10 L de açaí pesa
 *   de 7,4 a 8,5 kg; não dá para adivinhar).
 * - Qualquer outra: erro. Nunca devolve zero no lugar de "não sei".
 *
 * Nada aqui muda o cálculo de hoje: o motor (`lib/calculo.ts`) continua
 * lendo `custo_por_unidade` do banco como sempre.
 */

/** Unidades gravadas em `insumos.unidade_medida`. */
export type UnidadeMedida = "kg" | "g" | "L" | "ml" | "un";

/** Formas de compra: as de medida e as de embalagem fechada. */
export type UnidadeCompra = UnidadeMedida | "duzia" | "bandeja" | "caixa" | "pacote";

export type Dimensao = "massa" | "volume" | "contagem" | "embalagem";

/** Quanto vale 1 da unidade na menor unidade da dimensão (g, ml, un). */
const FATOR: Record<UnidadeCompra, number> = {
  kg: 1000,
  g: 1,
  L: 1000,
  ml: 1,
  un: 1,
  duzia: 12,
  bandeja: 1,
  caixa: 1,
  pacote: 1,
};

const DIMENSAO: Record<UnidadeCompra, Dimensao> = {
  kg: "massa",
  g: "massa",
  L: "volume",
  ml: "volume",
  un: "contagem",
  duzia: "contagem",
  bandeja: "embalagem",
  caixa: "embalagem",
  pacote: "embalagem",
};

export const NOME_UNIDADE: Record<UnidadeCompra, string> = {
  kg: "kg",
  g: "g",
  L: "L",
  ml: "ml",
  un: "unidade",
  duzia: "dúzia",
  bandeja: "bandeja",
  caixa: "caixa",
  pacote: "pacote",
};

export function dimensao(u: UnidadeCompra): Dimensao {
  return DIMENSAO[u];
}

export function ehUnidadeCompra(u: unknown): u is UnidadeCompra {
  return typeof u === "string" && u in FATOR;
}

export type Conversao =
  | { ok: true; valor: number }
  | { ok: false; motivo: "invalido" | "precisa_peso" | "precisa_unidades" | "precisa_volume" | "incompativel"; mensagem: string };

/** O que foi medido na compra inteira: o peso, o volume ou quantas unidades. */
export interface Medido {
  valor: number;
  unidade: UnidadeMedida;
}

function numeroValido(n: number | null | undefined): n is number {
  return typeof n === "number" && Number.isFinite(n) && n > 0;
}

/**
 * Converte `valor` de uma unidade para outra.
 * `medido` é o total de TODO o `valor`: o peso (12 bananas pesaram 900 g)
 * ou quantas unidades vieram (1 pacote com 50 copos). Exigido quando a
 * conversão não sai sozinha.
 */
export function converter(
  valor: number | null | undefined,
  de: UnidadeCompra,
  para: UnidadeCompra,
  medido?: Medido | null
): Conversao {
  if (!numeroValido(valor)) {
    return { ok: false, motivo: "invalido", mensagem: "Informe uma quantidade maior que zero." };
  }
  const dDe = DIMENSAO[de];
  const dPara = DIMENSAO[para];

  if (de === para) return { ok: true, valor };

  // Mesma dimensão, menos embalagem fechada (caixa → caixa já saiu acima).
  if (dDe === dPara && dDe !== "embalagem") {
    return { ok: true, valor: (valor * FATOR[de]) / FATOR[para] };
  }

  // Para peso, vindo de contagem, embalagem ou volume: só com o peso.
  if (dPara === "massa" && dDe !== "massa") {
    if (!medido || DIMENSAO[medido.unidade] !== "massa" || !numeroValido(medido.valor)) {
      return {
        ok: false,
        motivo: "precisa_peso",
        mensagem:
          dDe === "volume"
            ? "Quanto pesa? Litro não vira quilo sem pesar."
            : "Quanto pesa o que você comprou?",
      };
    }
    return { ok: true, valor: (medido.valor * FATOR[medido.unidade]) / FATOR[para] };
  }

  // Pacote/caixa/bandeja de item inteiro: precisa saber quantas unidades vêm.
  if (dDe === "embalagem" && dPara === "contagem") {
    if (!medido || medido.unidade !== "un" || !numeroValido(medido.valor)) {
      return { ok: false, motivo: "precisa_unidades", mensagem: "Quantas unidades vêm?" };
    }
    return { ok: true, valor: medido.valor / FATOR[para] };
  }

  // 1 caixa de leite, 12 garrafas de água: precisa saber quantos litros vêm.
  if ((dDe === "embalagem" || dDe === "contagem") && dPara === "volume") {
    if (!medido || DIMENSAO[medido.unidade] !== "volume" || !numeroValido(medido.valor)) {
      return { ok: false, motivo: "precisa_volume", mensagem: "Quantos litros vêm?" };
    }
    return { ok: true, valor: (medido.valor * FATOR[medido.unidade]) / FATOR[para] };
  }

  return {
    ok: false,
    motivo: "incompativel",
    mensagem: `Não dá para converter ${NOME_UNIDADE[de]} em ${NOME_UNIDADE[para]}.`,
  };
}

/**
 * Unidade gravada no banco -> tipo daqui. O banco não valida o texto; o que
 * não for peso nem volume é tratado como unidade, igual ao motor.
 */
export function comoUnidade(u: string): UnidadeMedida {
  const t = u.trim().toLowerCase();
  if (t === "kg" || t === "g" || t === "ml") return t;
  return t === "l" ? "L" : "un";
}

/** Unidade-base do custo: preço por kg, por L ou por unidade. */
export type Base = "kg" | "L" | "un";

export function baseDe(u: UnidadeMedida): Base {
  const d = DIMENSAO[u];
  return d === "massa" ? "kg" : d === "volume" ? "L" : "un";
}

/**
 * Custo por kg, por L ou por unidade de um ingrediente com `quantidade`
 * APROVEITÁVEL na unidade dada. null quando preço ou quantidade não servem.
 * Ex.: R$ 9,99 por 0,9 kg -> R$ 11,10 o kg.
 */
export function custoPorBase(
  preco: number | null | undefined,
  quantidade: number | null | undefined,
  unidade: UnidadeMedida
): { valor: number; por: Base } | null {
  if (!numeroValido(preco) || !numeroValido(quantidade)) return null;
  const por = baseDe(unidade);
  const naBase = (quantidade * FATOR[unidade]) / FATOR[por];
  return { valor: preco / naBase, por };
}

/**
 * Custo de uma porção (ex.: 30 g) a partir do custo por base.
 * null se a porção não converte para a base (ex.: ml de algo em kg).
 */
export function custoDaPorcao(
  custo: { valor: number; por: Base },
  quantidade: number,
  unidade: UnidadeMedida
): number | null {
  const c = converter(quantidade, unidade, custo.por);
  return c.ok ? c.valor * custo.valor : null;
}

/** Quantidade na menor unidade da dimensão (g, ml ou un). */
export function naMenorUnidade(quantidade: number, unidade: UnidadeMedida): number {
  return quantidade * FATOR[unidade];
}
