import { arredondar90 } from "./calculo";

/**
 * CATÁLOGO DE PLATAFORMAS — os apps onde a açaiteria vende e o que cada
 * plano cobra. Módulo PURO, como o cálculo: sem Supabase, sem React.
 *
 * Os números são REFERÊNCIA pública (comparativos de dez/2026), não
 * contrato. Cada app muda tabela, dá isenção de lançamento e negocia
 * por loja. Por isso:
 *   - a tela sempre mostra "confira o seu contrato";
 *   - o lojista pode digitar a taxa dele por cima;
 *   - o admin pode trocar o catálogo inteiro pela chave `plataformas`
 *     de config_app, sem redeploy (ver getConfigApp).
 *
 * O que entra no preço é UMA porcentagem: comissão + taxa de pagamento
 * online. A mensalidade é valor fixo por mês, então não entra na taxa —
 * a tela avisa para somá-la aos gastos da loja.
 */

export type QuemEntrega = "loja" | "app";

export interface PlanoPlataforma {
  id: string;
  nome: string;
  quemEntrega: QuemEntrega;
  /** Comissão sobre o pedido, em %. */
  comissaoPct: number;
  /** Taxa de pagamento online (cartão/Pix pelo app), em %. */
  pagamentoPct: number;
  /** Mensalidade em R$ (null = não cobra). */
  mensalidade: number | null;
  /** Detalhe curto: quando a mensalidade vale, isenções etc. */
  observacao?: string;
}

export interface Plataforma {
  id: string;
  nome: string;
  /** Cor da marca, só para a bolinha do card. */
  cor: string;
  planos: PlanoPlataforma[];
  /**
   * false = o app não publica tabela; os números são estimativa.
   * A tela mostra um aviso mais forte nesse caso.
   */
  tabelaPublica: boolean;
  aviso?: string;
}

export const PLATAFORMAS_PADRAO: Plataforma[] = [
  {
    id: "ifood",
    nome: "iFood",
    cor: "#EA1D2C",
    tabelaPublica: true,
    planos: [
      {
        id: "basico",
        nome: "Plano Básico",
        quemEntrega: "loja",
        comissaoPct: 12,
        pagamentoPct: 3.2,
        mensalidade: 110,
        observacao: "Mensalidade só para quem fatura mais de R$ 1.800 no mês no app.",
      },
      {
        id: "entrega",
        nome: "Plano Entrega",
        quemEntrega: "app",
        comissaoPct: 23,
        pagamentoPct: 3.2,
        mensalidade: 150,
        observacao: "Mensalidade só para quem fatura mais de R$ 1.800 no mês no app.",
      },
    ],
  },
  {
    id: "99food",
    nome: "99Food",
    cor: "#FFC700",
    tabelaPublica: true,
    aviso:
      "Quem entrou na campanha de lançamento pode estar com comissão zero por um tempo. Veja o seu contrato.",
    planos: [
      {
        id: "propria",
        nome: "Entrega própria",
        quemEntrega: "loja",
        comissaoPct: 10.9,
        pagamentoPct: 3.2,
        mensalidade: null,
      },
      {
        id: "entrega",
        nome: "Entrega da 99",
        quemEntrega: "app",
        comissaoPct: 8.9,
        pagamentoPct: 3.2,
        mensalidade: null,
        observacao: "A taxa de entrega é paga pelo cliente.",
      },
    ],
  },
  {
    id: "keeta",
    nome: "Keeta",
    cor: "#00A86B",
    tabelaPublica: false,
    aviso:
      "A Keeta não publica tabela: a comissão sai na proposta de cada loja. Os números abaixo são estimativa — digite a do seu contrato.",
    planos: [
      {
        id: "propria",
        nome: "Entrega própria",
        quemEntrega: "loja",
        comissaoPct: 9,
        pagamentoPct: 3.2,
        mensalidade: null,
      },
      {
        id: "entrega",
        nome: "Entrega da Keeta",
        quemEntrega: "app",
        comissaoPct: 20,
        pagamentoPct: 3.2,
        mensalidade: null,
      },
    ],
  },
];

/** Plataforma usada quando a loja ainda não escolheu nenhuma. */
export const PLATAFORMA_PADRAO_ID = "ifood";

/** O que o app fica de cada venda, em %: comissão + pagamento online. */
export function taxaDoPlano(p: Pick<PlanoPlataforma, "comissaoPct" | "pagamentoPct">): number {
  return p.comissaoPct + p.pagamentoPct;
}

/** De cada R$ 100 vendidos, quanto chega na loja. */
export function sobraEm100(taxaPct: number): number {
  return 100 - taxaPct;
}

/**
 * Preço sugerido para um copo neste plano: a mesma conta de calcularCopo,
 * só trocando a taxa. Serve para comparar planos ANTES de escolher.
 */
export function precoNoPlano(custoTotal: number, metaLucro: number, taxaPct: number): number {
  const fator = 1 - taxaPct / 100;
  if (fator <= 0) return NaN;
  return arredondar90((custoTotal + metaLucro) / fator);
}

export function acharPlataforma(
  lista: Plataforma[],
  id: string | null | undefined
): Plataforma | null {
  if (!id) return null;
  return lista.find((p) => p.id === id) ?? null;
}

export function acharPlano(
  lista: Plataforma[],
  plataformaId: string | null | undefined,
  planoId: string | null | undefined
): PlanoPlataforma | null {
  const plat = acharPlataforma(lista, plataformaId);
  if (!plat || !planoId) return null;
  return plat.planos.find((p) => p.id === planoId) ?? null;
}

/**
 * Nome para as frases da tela ("Coloque a R$ 20,90 no iFood").
 * Conta antiga, sem plataforma gravada, continua lendo "iFood" — era o
 * único app que o sistema conhecia.
 */
export function nomeDaPlataforma(
  lista: Plataforma[],
  id: string | null | undefined
): string {
  return acharPlataforma(lista, id)?.nome ?? acharPlataforma(lista, PLATAFORMA_PADRAO_ID)?.nome ?? "iFood";
}

/**
 * Valida o catálogo vindo do banco (config_app.plataformas). JSON editado
 * à mão erra; um catálogo quebrado não pode derrubar a tela, então
 * qualquer defeito devolve null e o app usa o padrão.
 */
export function validarCatalogo(v: unknown): Plataforma[] | null {
  if (!Array.isArray(v) || v.length === 0) return null;
  const ok = v.every(
    (p) =>
      p &&
      typeof p.id === "string" &&
      typeof p.nome === "string" &&
      Array.isArray(p.planos) &&
      p.planos.length > 0 &&
      p.planos.every(
        (pl: unknown) =>
          pl !== null &&
          typeof pl === "object" &&
          typeof (pl as PlanoPlataforma).id === "string" &&
          typeof (pl as PlanoPlataforma).nome === "string" &&
          Number.isFinite((pl as PlanoPlataforma).comissaoPct) &&
          Number.isFinite((pl as PlanoPlataforma).pagamentoPct)
      )
  );
  if (!ok) return null;
  return (v as Plataforma[]).map((p) => ({
    ...p,
    cor: typeof p.cor === "string" ? p.cor : "#3062E5",
    tabelaPublica: p.tabelaPublica !== false,
    planos: p.planos.map((pl) => ({
      ...pl,
      quemEntrega: pl.quemEntrega === "app" ? "app" : "loja",
      mensalidade: typeof pl.mensalidade === "number" ? pl.mensalidade : null,
    })),
  }));
}
