import type { SupabaseClient } from "@supabase/supabase-js";
import { TAXA_PROPRIA, type ModeloEntrega, type ResultadoCopo } from "./calculo";
import { nomePlataforma, type PlataformaId, type TaxasPlataformas } from "./plataformas";

/**
 * Onde a loja vende. Cada lugar fica com uma parte diferente da venda, então
 * o mesmo copo tem um preço em cada um.
 */

export type CanalId = PlataformaId | "balcao";

/** A ordem da tela. O primeiro ligado (com taxa) é o canal principal. */
export const ORDEM_CANAIS: CanalId[] = ["ifood", "99food", "keeta", "balcao"];

/** Entrega da 99 por pedido, para quem ainda não olhou o extrato: vai de R$ 4,50 (até 3 km) a R$ 8,50 (7 a 8 km). */
export const ENTREGA_99_PADRAO = 8.5;
export const TAXA_MAXIMA = 60;

export interface Canal {
  id: CanalId;
  ativo: boolean;
  /** Quem entrega. No balcão não existe entrega. */
  modelo: ModeloEntrega;
  /** % que o lugar fica de cada venda; null = o lojista ainda não digitou. */
  taxa: number | null;
  custoPorPedido: number;
  itensPorPedido: number;
  /** Desconto que a loja costuma dar aqui, em % (só a parte que ela paga). */
  descontoPct: number;
}

/** Linha de `canais_venda`. */
export interface LinhaCanal {
  canal: CanalId;
  ativo: boolean;
  modelo: ModeloEntrega | null;
  taxa_pct: number | string | null;
  custo_por_pedido: number | string;
  itens_por_pedido: number | string;
  desconto_pct: number | string;
}

/** O que a conta já tinha antes de existir preço por canal. */
export interface LojaAntiga {
  plataforma: PlataformaId | null;
  modelo_entrega: ModeloEntrega;
  taxa_plataforma: number;
  taxa_entrega: number | null;
  canais: LinhaCanal[] | null;
}

export function nomeCanal(id: CanalId): string {
  return id === "balcao" ? "balcão" : nomePlataforma(id);
}

/** Para começo de frase e etiqueta. */
export function tituloCanal(id: CanalId): string {
  return id === "balcao" ? "Balcão" : nomePlataforma(id);
}

const artigo = (id: CanalId) => (id === "keeta" ? "a" : "o");
/** "no iFood", "na Keeta", "no balcão". */
export const noCanal = (id: CanalId) => `n${artigo(id)} ${nomeCanal(id)}`;
/** "do iFood", "da Keeta", "do balcão". */
export const doCanal = (id: CanalId) => `d${artigo(id)} ${nomeCanal(id)}`;

/** Só a 99 cobra a entrega à parte, por distância. */
export function cobraEntrega(c: Pick<Canal, "id" | "modelo">): boolean {
  return c.id === "99food" && c.modelo === "plataforma";
}

export function entregaPorItem(c: Canal): number {
  return cobraEntrega(c) ? c.custoPorPedido / Math.max(1, c.itensPorPedido) : 0;
}

export function faltaEntrega(c: Canal): boolean {
  return c.ativo && cobraEntrega(c) && c.custoPorPedido === 0;
}

/** O canal como ele começa quando ninguém mexeu nele. */
function canalInicial(id: CanalId, ativo: boolean, modelo: ModeloEntrega, taxas: TaxasPlataformas): Canal {
  if (id === "balcao") return { id, ativo, modelo: "propria", taxa: 0, custoPorPedido: 0, itensPorPedido: 1, descontoPct: 0 };
  return {
    id,
    ativo,
    modelo,
    taxa: taxas[id][modelo],
    custoPorPedido: cobraEntrega({ id, modelo }) ? ENTREGA_99_PADRAO : 0,
    itensPorPedido: 1,
    descontoPct: 0,
  };
}

/**
 * Os quatro canais da loja, na ordem da tela.
 *
 *  - com linhas no banco: elas mandam; canal sem linha aparece desligado.
 *  - conta que já tinha escolhido app, ou leitura que falhou: o app e a taxa
 *    de antes, mais o balcão. O preço sai igual ao que sempre saiu.
 *  - conta nova: iFood, 99Food e balcão ligados, com as taxas de referência.
 */
export function canaisDaLoja(r: LojaAntiga, taxas: TaxasPlataformas): Canal[] {
  const linhas = r.canais ?? [];
  const antiga = r.canais === null || r.plataforma !== null;
  const appAntigo: CanalId = r.plataforma ?? "ifood";

  return ORDEM_CANAIS.map((id) => {
    const l = linhas.find((x) => x.canal === id);
    if (l) {
      return {
        id,
        ativo: l.ativo,
        modelo: l.modelo ?? "propria",
        taxa: l.taxa_pct === null ? null : Number(l.taxa_pct),
        custoPorPedido: Number(l.custo_por_pedido),
        itensPorPedido: Number(l.itens_por_pedido),
        descontoPct: Number(l.desconto_pct ?? 0),
      };
    }
    if (linhas.length > 0) return canalInicial(id, false, r.modelo_entrega, taxas);
    if (antiga) {
      const c = canalInicial(id, id === appAntigo || id === "balcao", r.modelo_entrega, taxas);
      return id === appAntigo ? { ...c, taxa: taxaAntiga(r), custoPorPedido: 0 } : c;
    }
    return canalInicial(id, id !== "keeta", r.modelo_entrega, taxas);
  });
}

function taxaAntiga(r: LojaAntiga): number {
  return r.taxa_entrega ?? (r.modelo_entrega === "propria" ? TAXA_PROPRIA : r.taxa_plataforma);
}

/** Ligado e com taxa: dá para dizer um preço. */
export function temTaxa(c: Canal): boolean {
  return c.ativo && c.taxa !== null;
}

/**
 * O canal da meta do mês, do simulador e do preço em destaque. A tela não
 * deixa ficar sem nenhum; se acontecer, vale o balcão, que não inventa taxa.
 */
export function canalPrincipal(canais: Canal[]): Canal {
  return canais.find(temTaxa) ?? { ...canais[canais.length - 1], taxa: canais[canais.length - 1].taxa ?? 0 };
}

export interface PrecoNoCanal {
  canal: Canal;
  /** null = o lojista ainda não digitou a taxa: não existe preço a mostrar. */
  r: ResultadoCopo | null;
}

/** O mesmo copo em cada lugar ligado, na ordem da tela. */
export function emCadaCanal(canais: Canal[], calcular: (c: Canal) => ResultadoCopo): PrecoNoCanal[] {
  return canais.filter((c) => c.ativo).map((canal) => ({ canal, r: canal.taxa === null ? null : calcular(canal) }));
}

export type Recusa = "ultimo" | "sem_taxa";

/** Dá para desligar? Pelo menos um lugar com preço tem de continuar ligado. */
export function recusaDesligar(canais: Canal[], id: CanalId): Recusa | null {
  const resto = canais.filter((c) => c.id !== id && c.ativo);
  if (resto.length === 0) return "ultimo";
  return resto.some(temTaxa) ? null : "sem_taxa";
}

/** "Eu entrego" / "O app entrega": troca a taxa pela de referência daquele plano. */
export function trocarModelo(c: Canal, modelo: ModeloEntrega, taxas: TaxasPlataformas): Canal {
  if (c.id === "balcao") return c;
  const novo = { ...c, modelo, taxa: taxas[c.id][modelo] ?? c.taxa };
  return { ...novo, custoPorPedido: cobraEntrega(novo) ? c.custoPorPedido || ENTREGA_99_PADRAO : 0 };
}

export function paraLinha(c: Canal): LinhaCanal {
  return {
    canal: c.id,
    ativo: c.ativo,
    modelo: c.id === "balcao" ? null : c.modelo,
    taxa_pct: c.taxa,
    custo_por_pedido: c.custoPorPedido,
    itens_por_pedido: c.itensPorPedido,
    desconto_pct: c.descontoPct,
  };
}

/** [] = conta nova; null = não deu para ler (a conta segue com a taxa antiga). */
export async function carregarCanais(client: SupabaseClient, restauranteId: string): Promise<LinhaCanal[] | null> {
  const { data, error } = await client
    .from("canais_venda")
    .select("canal, ativo, modelo, taxa_pct, custo_por_pedido, itens_por_pedido, desconto_pct")
    .eq("restaurante_id", restauranteId);
  if (error) {
    console.error("[canais] não carregou:", error);
    return null;
  }
  return (data as LinhaCanal[]) ?? [];
}

/**
 * Grava o canal que mudou. Na primeira vez da conta grava os quatro, para o
 * que ela viu na tela não mudar depois.
 */
export async function gravarCanal(
  client: SupabaseClient,
  restauranteId: string,
  canais: Canal[],
  mudou: Canal,
  primeiraVez: boolean
) {
  const depois = canais.map((c) => (c.id === mudou.id ? mudou : c));
  const linhas = (primeiraVez ? depois : [mudou]).map((c) => ({ restaurante_id: restauranteId, ...paraLinha(c) }));
  const { error } = await client.from("canais_venda").upsert(linhas, { onConflict: "restaurante_id,canal" });
  if (error) return error;

  // Espelho do app principal nas colunas antigas: é o caminho de volta, e o
  // que tira o aviso "você ainda não disse em qual app vende".
  // Mexer em outro lugar não conta como ter conferido a taxa do principal.
  const appDe = (lista: Canal[]) => lista.find((c) => temTaxa(c) && c.id !== "balcao");
  const app = appDe(depois);
  if (!app || !(primeiraVez || app.id === mudou.id || appDe(canais)?.id === mudou.id)) return null;
  const { error: e2 } = await client
    .from("restaurantes")
    .update({ plataforma: app.id, modelo_entrega: app.modelo, taxa_entrega: app.taxa })
    .eq("id", restauranteId);
  return e2;
}
