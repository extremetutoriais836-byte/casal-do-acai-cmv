import type { ModeloEntrega } from "./calculo";

/**
 * Os apps de delivery que o lojista pode escolher e a taxa de cada plano.
 *
 * "Taxa" aqui é o total que o app fica de cada venda: comissão + taxa do
 * pagamento feito pelo app. Valores de referência (dez/2026, levantados em
 * guias públicos — as páginas oficiais não publicam tudo):
 *
 *   iFood   Plano Básico (loja entrega)   12% + 3,2% = 15,2%
 *           Plano Entrega (iFood entrega) 23% + 3,2% = 26,2%
 *   99Food  Entrega própria               10,9% + 3,2% = 14,1%
 *           Entrega pela 99                8,9% + 3,2% = 12,1% (+ custo por distância)
 *   Keeta   não divulga a comissão: o lojista digita a do contrato.
 *
 * O admin pode trocar qualquer número em `config_app.taxas_plataformas`
 * sem publicar o app de novo; o lojista sempre pode digitar a do contrato.
 */

export type PlataformaId = "ifood" | "99food" | "keeta";

export interface PlanoPlataforma {
  modelo: ModeloEntrega;
  nome: string;
  quemEntrega: string;
  /** Como a taxa se compõe, em palavras. */
  composicao: string;
  /** Algo que o lojista precisa saber (mensalidade, custo extra). */
  aviso?: string;
}

export interface Plataforma {
  id: PlataformaId;
  nome: string;
  planos: [PlanoPlataforma, PlanoPlataforma];
}

export const PLATAFORMAS: Plataforma[] = [
  {
    id: "ifood",
    nome: "iFood",
    planos: [
      {
        modelo: "propria",
        nome: "Plano Básico",
        quemEntrega: "Você entrega (motoboy próprio)",
        composicao: "12% de comissão + 3,2% do pagamento pelo app",
        aviso: "Mensalidade de R$ 110 quando a loja fatura mais de R$ 1.800 no mês — coloque nos gastos do mês.",
      },
      {
        modelo: "plataforma",
        nome: "Plano Entrega",
        quemEntrega: "O iFood entrega",
        composicao: "23% de comissão + 3,2% do pagamento pelo app",
        aviso: "Mensalidade de R$ 150 quando a loja fatura mais de R$ 1.800 no mês — coloque nos gastos do mês.",
      },
    ],
  },
  {
    id: "99food",
    nome: "99Food",
    planos: [
      {
        modelo: "propria",
        nome: "Entrega própria",
        quemEntrega: "Você entrega (motoboy próprio)",
        composicao: "10,9% de comissão + 3,2% do pagamento pelo app",
      },
      {
        modelo: "plataforma",
        nome: "Entrega pela 99",
        quemEntrega: "A 99 entrega",
        composicao: "8,9% de comissão + 3,2% do pagamento pelo app",
        aviso: "A 99 também cobra um custo por distância que não divulga. Confira no seu extrato e ajuste a taxa.",
      },
    ],
  },
  {
    id: "keeta",
    nome: "Keeta",
    planos: [
      {
        modelo: "propria",
        nome: "Entrega própria",
        quemEntrega: "Você entrega (motoboy próprio)",
        composicao: "A Keeta não divulga a comissão: digite a do seu contrato + 3,2% do pagamento pelo app.",
      },
      {
        modelo: "plataforma",
        nome: "Entrega pela Keeta",
        quemEntrega: "A Keeta entrega",
        composicao: "A Keeta não divulga a comissão: digite a do seu contrato + 3,2% do pagamento pelo app.",
      },
    ],
  },
];

/** Taxa total por plataforma e plano; null = não divulgada (o lojista digita). */
export type TaxasPlataformas = Record<PlataformaId, Record<ModeloEntrega, number | null>>;

export const TAXAS_PLATAFORMAS_PADRAO: TaxasPlataformas = {
  ifood: { propria: 15.2, plataforma: 26.2 },
  "99food": { propria: 14.1, plataforma: 12.1 },
  keeta: { propria: null, plataforma: null },
};

const IDS: PlataformaId[] = ["ifood", "99food", "keeta"];

export function ehPlataforma(v: unknown): v is PlataformaId {
  return typeof v === "string" && (IDS as string[]).includes(v);
}

export function plataformaPorId(id: PlataformaId | null | undefined): Plataforma {
  return PLATAFORMAS.find((p) => p.id === id) ?? PLATAFORMAS[0];
}

/** Nome para as frases da tela ("Coloque a R$ 20,90 no 99Food."). Sem escolha = iFood. */
export function nomePlataforma(id: PlataformaId | null | undefined): string {
  return plataformaPorId(id).nome;
}

function taxaValida(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v.replace(",", ".")) : NaN;
  return Number.isFinite(n) && n >= 0 && n <= 60 ? n : null;
}

/**
 * O que o admin gravou em `config_app.taxas_plataformas`, por cima do
 * padrão. Valor ausente ou inválido = o padrão; `null` explícito = "não
 * divulgada".
 */
export function mesclarTaxas(gravado: unknown): TaxasPlataformas {
  const saida: TaxasPlataformas = {
    ifood: { ...TAXAS_PLATAFORMAS_PADRAO.ifood },
    "99food": { ...TAXAS_PLATAFORMAS_PADRAO["99food"] },
    keeta: { ...TAXAS_PLATAFORMAS_PADRAO.keeta },
  };
  if (typeof gravado !== "object" || gravado === null) return saida;
  const g = gravado as Record<string, unknown>;
  for (const id of IDS) {
    const p = g[id];
    if (typeof p !== "object" || p === null) continue;
    const planos = p as Record<string, unknown>;
    for (const modelo of ["propria", "plataforma"] as const) {
      if (!(modelo in planos)) continue;
      saida[id][modelo] = planos[modelo] === null ? null : taxaValida(planos[modelo]) ?? saida[id][modelo];
    }
  }
  return saida;
}

/** "15,2 %" */
export function textoTaxa(t: number): string {
  return `${String(Math.round(t * 10) / 10).replace(".", ",")} %`;
}
