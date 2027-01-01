import type { SupabaseClient } from "@supabase/supabase-js";
import { unidadeEscalavel } from "./format";
import type { FichaCalc, InsumoCalc, TipoItem, UnidadeBase } from "./calculo";
import { papelDoInsumo } from "./papel";

/**
 * Ponte entre o banco e o motor de cálculo.
 *
 * O banco guarda cada insumo na unidade em que o lojista COMPRA (açaí em
 * kg, leite condensado em g, copo em un) e guarda a quantidade do
 * ingrediente nessa mesma unidade — 160 g de açaí ficam gravados como
 * 0,16 kg, para a view `vw_cmv_ficha` continuar somando certo.
 *
 * O motor, por outro lado, só pensa em g / ml / un. É aqui que a tradução
 * acontece, num lugar só: nenhuma tela converte unidade por conta própria.
 */

export interface InsumoRow {
  id: string;
  nome: string;
  unidade_medida: string;
  custo_por_unidade: number;
  preco_pago: number;
  quantidade_embalagem: number;
  como_compra: string | null;
  /**
   * Etapa 2C. `quantidade_embalagem` é o que dá para USAR; `compra_*` é o que
   * veio da loja. O motor não lê nada disto: só a tela de ingredientes pede
   * estas colunas, por isso são opcionais.
   */
  categoria?: string | null;
  compra_quantidade?: number | null;
  compra_unidade?: string | null;
  rendimento_origem?: string | null;
  alertas_confirmados?: string[];
  /** Última vez que o lojista viu a conta e disse "está certo". */
  conferido_em?: string | null;
  /** Última alteração de verdade (gatilho no banco). */
  updated_at?: string | null;
  /** "Não uso": some das listas e do seletor, mas continua no banco. */
  oculto?: boolean;
  /**
   * Feito na loja (massa, molho). `preco_pago` e `custo_por_unidade` são
   * calculados ao ler, pelo preço atual de cada item: ver `resolverReceitas`.
   */
  receita?: boolean;
  itens_receita?: ItemReceita[];
  /** Por que não dá para calcular. null = a conta fecha. */
  receita_problema?: ProblemaReceita | null;
}

/** O que vai numa receita, na medida em que foi digitado (g, ml ou un). */
export interface ItemReceita {
  receita_id: string;
  insumo_id: string;
  quantidade: number;
  unidade: UnidadeBase;
}

export type ProblemaReceita = "vazia" | "sumiu" | "medida" | "sem_preco";

/** Quanto custa fazer a receita inteira, com os preços de agora. */
export function custoDaReceita(
  itens: Pick<ItemReceita, "insumo_id" | "quantidade" | "unidade">[],
  porId: Map<string, InsumoRow>
): { custo: number; problema: ProblemaReceita | null } {
  if (itens.length === 0) return { custo: 0, problema: "vazia" };
  let custo = 0;
  for (const it of itens) {
    const i = porId.get(it.insumo_id);
    // Receita dentro de receita o banco recusa; aqui seria conta sem fim.
    if (!i || i.receita) return { custo: 0, problema: "sumiu" };
    if (unidadeBaseDe(i.unidade_medida) !== it.unidade) return { custo: 0, problema: "medida" };
    const um = custoUnitarioBase(i);
    if (!(um > 0) || !(Number(it.quantidade) > 0)) return { custo: 0, problema: "sem_preco" };
    custo += Number(it.quantidade) * um;
  }
  return { custo, problema: null };
}

/**
 * Põe em cada receita o custo de agora. Farinha subiu, a massa sobe junto em
 * todas as pizzas. Com problema, o preço vira 0: as telas tratam como
 * "ingrediente sem preço" e não sugerem nada.
 */
export function resolverReceitas(insumos: InsumoRow[], linhas?: ItemReceita[]): InsumoRow[] {
  if (!insumos.some((i) => i.receita)) return insumos;
  const porId = new Map(insumos.map((i) => [i.id, i]));
  return insumos.map((i) => {
    if (!i.receita) return i;
    const itens = linhas ? linhas.filter((l) => l.receita_id === i.id) : i.itens_receita ?? [];
    const { custo, problema } = custoDaReceita(itens, porId);
    return { ...i, itens_receita: itens, receita_problema: problema, preco_pago: custo, custo_por_unidade: custo / Number(i.quantidade_embalagem) };
  });
}

/** Usa este ingrediente, direto ou dentro de uma receita. */
export function usaInsumo(f: FichaRow, insumoId: string, porId: Map<string, InsumoRow>): boolean {
  return todosOsItens(f).some(
    (it) => it.insumo_id === insumoId || porId.get(it.insumo_id)?.itens_receita?.some((r) => r.insumo_id === insumoId)
  );
}

export interface ItemRow {
  id: string;
  insumo_id: string;
  quantidade_utilizada: number;
  tipo: TipoItem;
  /** "Quase todo mundo pega" (regra 2). */
  quase_sempre?: boolean;
}

export interface FichaRow {
  id: string;
  nome_prato: string;
  preco_venda: number;
  tamanho_ml: number | null;
  adicionais_gratis_max: number;
  /** Regra 2: quantos o cliente costuma pegar (null = o máximo) e se pode repetir. */
  adicionais_media_qtd?: number | null;
  adicional_repete?: boolean;
  meta_lucro: number | null;
  ordem: number;
  origem_template: string | null;
  /** Alertas do copo em que o lojista respondeu "está certo". */
  alertas_confirmados?: string[];
  itens: ItemRow[];
  /** Combo: outros itens do cardápio que vão junto. Ausente ou vazio = não é combo. */
  produtos?: ProdutoDoCombo[];
  /** "mais_caro" = meio a meio: dos itens juntos, conta só o de maior custo. */
  regra_combo?: "soma" | "mais_caro";
}

/** Linha de `itens_combo`. */
export interface LinhaCombo {
  id: string;
  ficha_tecnica_id: string;
  produto_id: string;
  quantidade: number;
}

export interface ProdutoDoCombo {
  id: string;
  produto_id: string;
  quantidade: number;
  /** null = não existe mais: a conta fica incompleta. */
  ficha: FichaRow | null;
}

/** Liga cada combo aos itens que ele leva. */
export function ligarCombos(fichas: FichaRow[], linhas: LinhaCombo[]): FichaRow[] {
  if (linhas.length === 0) return fichas;
  const porId = new Map(fichas.map((f) => [f.id, f]));
  const doCombo = Map.groupBy(linhas, (l) => l.ficha_tecnica_id);
  return fichas.map((f) => {
    const juntos = doCombo.get(f.id);
    if (!juntos) return f;
    return {
      ...f,
      produtos: juntos.map((l) => ({
        id: l.id,
        produto_id: l.produto_id,
        quantidade: Number(l.quantidade),
        // Combo dentro de combo o banco recusa; aqui vira conta incompleta.
        ficha: doCombo.has(l.produto_id) ? null : porId.get(l.produto_id) ?? null,
      })),
    };
  });
}

/** Tem algo dentro: ingrediente próprio ou outro item. */
export function temConteudo(f: FichaRow): boolean {
  return f.itens.length > 0 || (f.produtos?.length ?? 0) > 0;
}

/** Os ingredientes próprios e os dos itens que vão junto. */
export function todosOsItens(f: FichaRow): ItemRow[] {
  return [...f.itens, ...(f.produtos ?? []).flatMap((p) => p.ficha?.itens ?? [])];
}

/* ------------------------------------------------------------------ *
 *  Tradução de unidades
 * ------------------------------------------------------------------ */

/** kg -> g, L -> ml, qualquer outra coisa -> ela mesma (g, ml ou un). */
export function unidadeBaseDe(unidadeCompra: string): UnidadeBase {
  const u = unidadeCompra.trim().toLowerCase();
  if (u === "kg" || u === "g") return "g";
  if (u === "l" || u === "ml") return "ml";
  return "un";
}

/**
 * Custo de UMA unidade-base. `custo_por_unidade` é por unidade de COMPRA
 * (R$ 9,80 por kg), então quem compra em kg/L divide por mil.
 */
export function custoUnitarioBase(i: InsumoRow): number {
  const c = Number(i.custo_por_unidade) || 0;
  return unidadeEscalavel(i.unidade_medida) ? c / 1000 : c;
}

/** Quantidade gravada (0,16 kg) -> quantidade na unidade-base (160 g). */
export function quantidadeBase(armazenada: number, unidadeCompra: string): number {
  return unidadeEscalavel(unidadeCompra) ? armazenada * 1000 : armazenada;
}

/** Quantidade na unidade-base (160 g) -> quantidade a gravar (0,16 kg). */
export function quantidadeArmazenada(base: number, unidadeCompra: string): number {
  return unidadeEscalavel(unidadeCompra) ? base / 1000 : base;
}

export function paraInsumoCalc(i: InsumoRow): InsumoCalc {
  return {
    id: i.id,
    nome: i.nome,
    custoUnitario: custoUnitarioBase(i),
    unidadeBase: unidadeBaseDe(i.unidade_medida),
    embalagem: papelDoInsumo(i) === "embalagem",
  };
}

export function indexarCalc(insumos: InsumoRow[]): Map<string, InsumoCalc> {
  return new Map(insumos.map((i) => [i.id, paraInsumoCalc(i)]));
}

export function paraFichaCalc(f: FichaRow, porId: Map<string, InsumoRow>): FichaCalc {
  return {
    id: f.id,
    nome: f.nome_prato,
    tamanhoMl: f.tamanho_ml,
    adicionaisGratisMax: f.adicionais_gratis_max ?? 0,
    adicionaisMediaQtd: f.adicionais_media_qtd == null ? null : Number(f.adicionais_media_qtd),
    adicionalRepete: f.adicional_repete ?? false,
    metaLucro: f.meta_lucro,
    precoVenda: f.preco_venda,
    regraCombo: f.regra_combo === "mais_caro" ? "mais_caro" : "soma",
    produtos: (f.produtos ?? []).map((p) => ({ id: p.id, quantidade: p.quantidade, ficha: p.ficha && paraFichaCalc(p.ficha, porId) })),
    itens: f.itens.map((it) => {
      const ins = porId.get(it.insumo_id);
      return {
        insumoId: it.insumo_id,
        quantidade: ins
          ? quantidadeBase(Number(it.quantidade_utilizada) || 0, ins.unidade_medida)
          : Number(it.quantidade_utilizada) || 0,
        tipo: (it.tipo ?? "base") as TipoItem,
        quaseSempre: it.quase_sempre ?? false,
      };
    }),
  };
}

/* ------------------------------------------------------------------ *
 *  Leitura
 * ------------------------------------------------------------------ */

const COLUNAS_INSUMO =
  "id, nome, unidade_medida, custo_por_unidade, preco_pago, quantidade_embalagem, como_compra, " +
  "categoria, compra_quantidade, compra_unidade, rendimento_origem, conferido_em, oculto, alertas_confirmados, updated_at, receita";
const COLUNAS_FICHA =
  "id, nome_prato, preco_venda, tamanho_ml, adicionais_gratis_max, meta_lucro, ordem, origem_template, alertas_confirmados, " +
  "adicionais_media_qtd, adicional_repete, regra_combo";

export interface DadosCardapio {
  insumos: InsumoRow[];
  fichas: FichaRow[];
  /** Insumo por id, na forma de banco (a tela precisa da unidade de compra). */
  insumoPorId: Map<string, InsumoRow>;
  /** Insumo por id, na forma do motor. */
  calcPorId: Map<string, InsumoCalc>;
}

/** Os ingredientes da loja, com o custo das receitas já calculado. */
export async function carregarInsumos(supabase: SupabaseClient, restauranteId: string): Promise<InsumoRow[]> {
  const { data, error } = await supabase.from("insumos").select(COLUNAS_INSUMO).eq("restaurante_id", restauranteId).order("nome");
  if (error) throw error;
  const insumos = (data as unknown as InsumoRow[]) ?? [];
  const receitas = insumos.filter((i) => i.receita).map((i) => i.id);
  if (receitas.length === 0) return insumos;
  const r = await supabase.from("itens_receita").select("receita_id, insumo_id, quantidade, unidade").in("receita_id", receitas);
  if (r.error) throw r.error;
  return resolverReceitas(insumos, (r.data as ItemReceita[]) ?? []);
}

/**
 * Lê insumos + fichas + ingredientes numa ida só. As três telas que
 * mostram custo (/fichas, /ficha-tecnica, /dashboard) usam esta função,
 * então não há como uma divergir das outras.
 */
export async function carregarCardapio(
  supabase: SupabaseClient,
  restauranteId: string
): Promise<DadosCardapio> {
  const [insumos, ficRes] = await Promise.all([
    carregarInsumos(supabase, restauranteId),
    supabase
      .from("fichas_tecnicas")
      .select(COLUNAS_FICHA)
      .eq("restaurante_id", restauranteId)
      .order("ordem")
      .order("nome_prato"),
  ]);

  if (ficRes.error) throw ficRes.error;

  const base = (ficRes.data as unknown as Omit<FichaRow, "itens">[]) ?? [];

  const porFicha = new Map<string, ItemRow[]>();
  let combos: LinhaCombo[] = [];
  if (base.length > 0) {
    const ids = base.map((f) => f.id);
    const [{ data: itens, error }, cmb] = await Promise.all([
      supabase
        .from("ingredientes_ficha")
        .select("id, ficha_tecnica_id, insumo_id, quantidade_utilizada, tipo, quase_sempre")
        .in("ficha_tecnica_id", ids),
      supabase.from("itens_combo").select("id, ficha_tecnica_id, produto_id, quantidade").in("ficha_tecnica_id", ids).order("criado_em"),
    ]);
    if (error) throw error;
    // Sem os combos, o preço deles sairia baixo demais: melhor não mostrar nada.
    if (cmb.error) throw cmb.error;
    combos = (cmb.data as LinhaCombo[]) ?? [];
    for (const it of (itens as (ItemRow & { ficha_tecnica_id: string })[]) ?? []) {
      const lista = porFicha.get(it.ficha_tecnica_id);
      if (lista) lista.push(it);
      else porFicha.set(it.ficha_tecnica_id, [it]);
    }
  }

  // Ordena por tamanho quando houver: 300 antes de 1000, e não "1 litro"
  // antes de "300 ml" como a ordem alfabética faria.
  const fichas = ligarCombos(
    base.map((f) => ({ ...f, itens: porFicha.get(f.id) ?? [] })),
    combos
  ).sort(
      (a, b) =>
        (a.ordem ?? 0) - (b.ordem ?? 0) ||
        (a.tamanho_ml ?? Infinity) - (b.tamanho_ml ?? Infinity) ||
        a.nome_prato.localeCompare(b.nome_prato, "pt-BR")
  );

  return {
    insumos,
    fichas,
    insumoPorId: new Map(insumos.map((i) => [i.id, i])),
    calcPorId: indexarCalc(insumos),
  };
}

/** Soma dos gastos fixos do mês (todas as linhas de custos_fixos). */
export async function carregarGastoFixo(
  supabase: SupabaseClient,
  restauranteId: string
): Promise<number> {
  const { data, error } = await supabase
    .from("custos_fixos")
    .select("valor_mensal")
    .eq("restaurante_id", restauranteId);
  if (error) {
    console.error("[custos fixos] falha ao somar:", error);
    return 0;
  }
  return ((data ?? []) as { valor_mensal: number }[]).reduce(
    (acc, c) => acc + (Number(c.valor_mensal) || 0),
    0
  );
}
