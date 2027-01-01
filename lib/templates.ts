import type { SupabaseClient } from "@supabase/supabase-js";
import type { Categoria } from "./categorias";
import { conversao } from "./format";

/**
 * Cardápio padrão de açaiteria.
 *
 * A barreira do lojista novo não é calcular — é cadastrar. Ele abre o app,
 * vê um formulário vazio pedindo "preço do pacote" de catorze coisas e
 * desiste. Então um botão monta o cardápio inteiro, com preços de exemplo
 * marcados como tal, e ele só troca os números da última compra.
 *
 * Os modelos moram em `templates_ficha` (um registro por copo). Cada
 * registro carrega o catálogo COMPLETO de insumos mais os itens daquele
 * copo, de propósito: qualquer copo, sozinho, basta para montar a conta.
 */

export interface InsumoTemplate {
  nome: string;
  preco: number;
  /** Quantidade na unidade de compra (10 kg, 395 g, 100 un). */
  quantidade: number;
  unidade: string;
  como_compra: string;
  /** Quando o nome não basta para saber se é comida ou embalagem. */
  categoria?: Categoria;
  /** Comida que muda de peso no preparo: o que se compra. `quantidade` é o que rende pronto. */
  compra?: { quantidade: number; unidade: string };
}

export interface ItemTemplate {
  nome: string;
  /** Quantidade em g / ml / un — a unidade-base, não a de compra. */
  quantidade: number;
  tipo: "base" | "adicional_gratis";
}

export interface PayloadTemplate {
  /** null fora da açaiteria. */
  tamanho_ml: number | null;
  adicionais_gratis_max: number;
  ordem: number;
  meta_lucro_sugerida: number | null;
  catalogo: InsumoTemplate[];
  itens: ItemTemplate[];
  /** Combo: outros modelos que vão junto. */
  produtos?: { modelo: string; quantidade: number }[];
}

export interface Template extends PayloadTemplate {
  /** nome_prato_modelo — é a chave que torna o import idempotente. */
  nomeModelo: string;
  nicho: string;
}

export const NICHO_PADRAO = "acaiteria";

/** Compara nomes de insumo como o lojista os vê: sem caixa, sem espaço extra. */
function chaveNome(nome: string): string {
  return nome.trim().toLowerCase();
}

/**
 * Os modelos de todos os tipos de loja: quem trocou de tipo continua vendo
 * "preço de exemplo" no que importou antes.
 *
 * Só os modelos no formato v2. A tabela também guarda os modelos da v1,
 * cujo `insumos` é um ARRAY simples em vez de um objeto com `catalogo` —
 * eles continuam lá, intocados, e são ignorados aqui pelo formato.
 */
function ehPayloadV2(v: unknown): v is PayloadTemplate {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  return Array.isArray(o.catalogo) && Array.isArray(o.itens);
}

export async function carregarTemplates(supabase: SupabaseClient): Promise<Template[]> {
  const { data, error } = await supabase.from("templates_ficha").select("nicho, nome_prato_modelo, insumos");

  if (error) {
    console.error("[templates] falha ao ler o cardápio padrão:", error);
    return [];
  }

  return ((data ?? []) as { nicho: string; nome_prato_modelo: string; insumos: unknown }[])
    .filter((r) => ehPayloadV2(r.insumos))
    .map((r) => ({
      nomeModelo: r.nome_prato_modelo,
      nicho: r.nicho,
      ...(r.insumos as PayloadTemplate),
    }))
    .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0) || (a.tamanho_ml ?? 0) - (b.tamanho_ml ?? 0));
}

export interface ResultadoImport {
  insumosCriados: number;
  insumosReaproveitados: number;
  fichasCriadas: number;
  fichasJaExistiam: number;
  itensCriados: number;
}

/**
 * Monta o cardápio padrão na conta do lojista. IDEMPOTENTE em duas frentes:
 *
 *   - insumo com o mesmo nome (ignorando caixa) é REAPROVEITADO, nunca
 *     duplicado e nunca sobrescrito. Se ele já corrigiu o preço do açaí,
 *     esse preço fica.
 *   - ficha cujo `origem_template` já existe é PULADA.
 *
 * Então clicar o botão duas vezes não cria nada em dobro, e não apaga nada.
 * Roda sob a sessão do usuário (RLS: restaurante_id = auth.uid()); não
 * precisa de service role.
 */
export async function importarCardapioPadrao(
  supabase: SupabaseClient,
  restauranteId: string,
  nicho: string = NICHO_PADRAO
): Promise<ResultadoImport> {
  const vazio: ResultadoImport = {
    insumosCriados: 0,
    insumosReaproveitados: 0,
    fichasCriadas: 0,
    fichasJaExistiam: 0,
    itensCriados: 0,
  };

  const templates = (await carregarTemplates(supabase)).filter((t) => t.nicho === nicho);
  if (templates.length === 0) return vazio;

  /* ---------- 1. Insumos: reaproveitar por nome, inserir o que falta --- */

  // O catálogo é o mesmo em todos os copos; unifica por nome.
  const catalogo = new Map<string, InsumoTemplate>();
  for (const t of templates) {
    for (const ins of t.catalogo) {
      if (!catalogo.has(chaveNome(ins.nome))) catalogo.set(chaveNome(ins.nome), ins);
    }
  }

  const { data: jaTem, error: erroLeitura } = await supabase
    .from("insumos")
    .select("id, nome, unidade_medida, oculto")
    .eq("restaurante_id", restauranteId);
  if (erroLeitura) throw erroLeitura;

  // nome normalizado -> { id, unidade }. A unidade importa: é nela que a
  // quantidade do ingrediente tem de ser gravada.
  const porNome = new Map<string, { id: string; unidade: string; oculto?: boolean }>();
  for (const r of (jaTem ?? []) as { id: string; nome: string; unidade_medida: string; oculto: boolean }[]) {
    porNome.set(chaveNome(r.nome), { id: r.id, unidade: r.unidade_medida, oculto: r.oculto });
  }

  const faltantes = [...catalogo.values()].filter((i) => !porNome.has(chaveNome(i.nome)));
  const reaproveitados = catalogo.size - faltantes.length;

  if (faltantes.length > 0) {
    const { data: novos, error } = await supabase
      .from("insumos")
      .insert(
        faltantes.map((i) => ({
          restaurante_id: restauranteId,
          nome: i.nome,
          como_compra: i.como_compra,
          preco_pago: i.preco,
          quantidade_embalagem: i.quantidade,
          unidade_medida: i.unidade,
          ...(i.categoria ? { categoria: i.categoria } : {}),
          ...(i.compra
            ? { compra_quantidade: i.compra.quantidade, compra_unidade: i.compra.unidade, rendimento_origem: "estimado" }
            : {}),
        }))
      )
      .select("id, nome, unidade_medida");
    if (error) throw error;
    for (const r of (novos ?? []) as { id: string; nome: string; unidade_medida: string }[]) {
      porNome.set(chaveNome(r.nome), { id: r.id, unidade: r.unidade_medida });
    }
  }

  /* ---------- 2. Fichas: pular as que já vieram deste template -------- */

  const { data: fichasExistentes, error: erroFichas } = await supabase
    .from("fichas_tecnicas")
    .select("id, origem_template")
    .eq("restaurante_id", restauranteId)
    .not("origem_template", "is", null);
  if (erroFichas) throw erroFichas;

  const jaImportadas = new Set(
    ((fichasExistentes ?? []) as { origem_template: string }[]).map((f) => f.origem_template)
  );

  const aCriar = templates.filter((t) => !jaImportadas.has(t.nomeModelo));
  if (aCriar.length === 0) {
    return {
      ...vazio,
      insumosCriados: faltantes.length,
      insumosReaproveitados: reaproveitados,
      fichasJaExistiam: templates.length,
    };
  }

  const { data: fichasNovas, error: erroInsert } = await supabase
    .from("fichas_tecnicas")
    .insert(
      aCriar.map((t) => ({
        restaurante_id: restauranteId,
        nome_prato: t.nomeModelo,
        // Preço zero de propósito: o app é que vai sugerir o preço. Pedir
        // ao lojista um preço agora seria pedir justamente o que ele não
        // sabe e veio aqui descobrir.
        preco_venda: 0,
        tamanho_ml: t.tamanho_ml,
        adicionais_gratis_max: t.adicionais_gratis_max,
        ordem: t.ordem,
        origem_template: t.nomeModelo,
      }))
    )
    .select("id, origem_template, tamanho_ml");
  if (erroInsert) throw erroInsert;

  const idPorModelo = new Map(
    ((fichasNovas ?? []) as { id: string; origem_template: string }[]).map((f) => [
      f.origem_template,
      f.id,
    ])
  );

  /* ---------- 3. Ingredientes das fichas novas, de uma vez ------------- */

  const linhas: {
    ficha_tecnica_id: string;
    insumo_id: string;
    quantidade_utilizada: number;
    tipo: string;
  }[] = [];

  for (const t of aCriar) {
    const fichaId = idPorModelo.get(t.nomeModelo);
    if (!fichaId) continue;
    for (const item of t.itens) {
      const insumo = porNome.get(chaveNome(item.nome));
      if (!insumo) {
        // Item do copo sem insumo no catálogo: o copo entra sem ele em vez
        // de o import inteiro falhar.
        console.warn(`[templates] item "${item.nome}" sem insumo correspondente; ignorado`);
        continue;
      }
      // O lojista disse "não uso": não volta pelo cardápio padrão.
      if (insumo.oculto) continue;
      linhas.push({
        ficha_tecnica_id: fichaId,
        insumo_id: insumo.id,
        // O template fala em g/ml/un; o banco guarda na unidade de compra
        // do insumo (160 g de açaí comprado em kg = 0,16).
        quantidade_utilizada: conversao(item.quantidade, insumo.unidade),
        tipo: item.tipo,
      });
    }
  }

  if (linhas.length > 0) {
    const { error } = await supabase.from("ingredientes_ficha").insert(linhas);
    if (error) throw error;
  }

  // Combos por último: o item que vai junto já tem de existir.
  const idDoModelo = new Map([
    ...((fichasExistentes ?? []) as { id: string; origem_template: string }[]).map((f) => [f.origem_template, f.id] as const),
    ...idPorModelo,
  ]);
  const combos = aCriar.flatMap((t) =>
    (t.produtos ?? []).flatMap((p) => {
      const ficha = idPorModelo.get(t.nomeModelo);
      const produto = idDoModelo.get(p.modelo);
      return ficha && produto ? [{ ficha_tecnica_id: ficha, produto_id: produto, quantidade: p.quantidade }] : [];
    })
  );
  if (combos.length > 0) {
    const { error } = await supabase.from("itens_combo").insert(combos);
    if (error) throw error;
  }

  /* ---------- 4. Copo principal: o menor, se ainda não houver --------- */

  const menor = [...(fichasNovas ?? [])].sort(
    (a, b) =>
      ((a as { tamanho_ml: number | null }).tamanho_ml ?? Number.MAX_SAFE_INTEGER) -
      ((b as { tamanho_ml: number | null }).tamanho_ml ?? Number.MAX_SAFE_INTEGER)
  )[0] as { id: string } | undefined;

  if (menor) {
    // `is null` garante que não sobrescreve a escolha de quem já escolheu.
    const { error } = await supabase
      .from("restaurantes")
      .update({ copo_principal: menor.id })
      .eq("id", restauranteId)
      .is("copo_principal", null);
    if (error) console.warn("[templates] não definiu o copo principal:", error);
  }

  return {
    insumosCriados: faltantes.length,
    insumosReaproveitados: reaproveitados,
    fichasCriadas: aCriar.length,
    fichasJaExistiam: templates.length - aCriar.length,
    itensCriados: linhas.length,
  };
}

/**
 * Preços do catálogo padrão, por nome normalizado. Serve para a tela
 * marcar "preço de exemplo" enquanto o lojista não trocou pelo dele.
 */
export function precosDeExemplo(templates: Template[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of templates) {
    for (const ins of t.catalogo) {
      if (!m.has(chaveNome(ins.nome))) m.set(chaveNome(ins.nome), ins.preco);
    }
  }
  return m;
}

/**
 * Preços do kit da primeira versão, que o app criava sozinho no cadastro.
 * Saiu do código em 01613e1, mas as contas daquela época ainda têm estes
 * valores — e eles nunca foram o preço de ninguém.
 */
const PRECOS_KIT_ANTIGO = new Map<string, number>([
  ["polpa de açaí", 20],
  ["creme de avelã", 20],
  ["leite condensado", 12.5],
  ["paçoca", 18],
  ["copo + tampa + colher", 40],
]);

/** O preço deste insumo ainda é o de exemplo (nunca foi editado)? */
export function ehPrecoDeExemplo(
  nome: string,
  precoPago: number,
  exemplos: Map<string, number>
): boolean {
  const chave = chaveNome(nome);
  return [exemplos.get(chave), PRECOS_KIT_ANTIGO.get(chave)].some(
    (ref) => ref !== undefined && Math.abs(ref - precoPago) < 0.005
  );
}
