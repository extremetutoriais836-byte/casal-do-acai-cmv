"use client";

import type { User } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import {
  FOLGA_PADRAO_PCT,
  META_LUCRO_PADRAO,
  TAXA_PLATAFORMA_PADRAO,
  type LojaCalc,
  type ModeloEntrega,
} from "./calculo";
import { traduzErroBanco, type ErroBanco } from "./erros";

export interface Restaurante {
  id: string;
  nome: string;
  email: string | null;
  telefone: string | null;
  nome_loja: string | null;
  faturamento_estimado: number | null;
  onboarding_ok: boolean;
  modelo_entrega: ModeloEntrega;
  taxa_plataforma: number;
  meta_lucro: number;
  bloqueado: boolean;
  /** Folga sobre o custo dos ingredientes (sobra, casca, derretimento). */
  folga_pct: number;
  /** Estimativa de copos vendidos no mês — rateia o gasto fixo. */
  copos_mes: number | null;
  /** Quanto o lojista quer tirar por mês, em reais. */
  meta_mensal: number | null;
  /** Ficha destacada no dashboard. */
  copo_principal: string | null;
  /** App onde vende (id de lib/plataformas). null = conta antiga, lida como iFood. */
  plataforma: string | null;
  /** Plano escolhido dentro do app. null = taxa digitada à mão / conta antiga. */
  plano_plataforma: string | null;
}

/** Usuário logado (ou null). Usar no mount das telas do painel. */
export async function getUsuarioAtual(): Promise<User | null> {
  const { data } = await supabase.auth.getUser();
  return data.user ?? null;
}

/**
 * Garante o registro em `restaurantes` (FK restaurante_id depende dele) e,
 * na PRIMEIRA vez, semeia as 5 fichas de açaí. Idempotente.
 * Retorna o restaurante já normalizado.
 */
export async function ensureRestauranteDoUsuario(user: User): Promise<Restaurante> {
  const nome =
    (user.user_metadata?.nome as string | undefined)?.trim() ||
    user.email?.split("@")[0] ||
    "Minha açaiteria";

  // Cria se não existir (id = auth.uid()). ignoreDuplicates evita corrida.
  const meta = user.user_metadata ?? {};
  const payload: Record<string, unknown> = {
    id: user.id,
    nome,
    email: user.email ?? null,
    telefone: (meta.telefone as string | undefined) ?? null,
    nome_loja: (meta.nome_loja as string | undefined)?.trim() || nome,
  };

  const error = await upsertTolerante(payload);
  if (error) {
    // Sem este registro nada funciona: os inserts de insumo/ficha/custo
    // quebram por chave estrangeira. Falhar aqui, com mensagem clara, é
    // melhor que deixar a conta pela metade e o erro aparecer em toda tela.
    console.error("[restaurante] falha ao criar/garantir o registro:", error);
    throw new Error(traduzErroBanco(error, "configurar sua conta"));
  }

  // NÃO semeia mais o kit da v1 aqui. O cardápio padrão passou a ser um
  // botão explícito em /insumos ("Usar o cardápio padrão"), com 4 copos,
  // adicionais grátis e 14 insumos. Semear por trás das cortinas deixava
  // a conta com 5 fichas antes de o dono pedir, escondia o card de
  // primeira vez e misturava os dois cardápios. Contas que já foram
  // semeadas continuam exatamente como estão — nada é apagado.

  return getRestaurante(user.id);
}

/** Lê o restaurante já com defaults aplicados. */
export async function getRestaurante(id: string): Promise<Restaurante> {
  const colunas =
    "id, nome, nome_loja, email, telefone, faturamento_estimado, onboarding_ok, " +
    "modelo_entrega, taxa_plataforma, meta_lucro, bloqueado, " +
    "folga_pct, copos_mes, meta_mensal, copo_principal";

  // As colunas de plataforma vêm de schema_plataforma.sql. Se a migração
  // ainda não rodou, o PostgREST recusa o select INTEIRO e a loja voltaria
  // com tudo no padrão. Então tenta com elas e, se faltar, lê sem.
  let { data, error } = await supabase
    .from("restaurantes")
    .select(`${colunas}, plataforma, plano_plataforma`)
    .eq("id", id)
    .single();
  if (error && colunaFaltante(error)) {
    console.warn("[restaurante] falta rodar schema_plataforma.sql — lendo sem plataforma.");
    ({ data, error } = await supabase.from("restaurantes").select(colunas).eq("id", id).single());
  }

  const r = (data ?? {}) as Partial<Restaurante>;
  return {
    id,
    nome: r.nome ?? "Minha açaiteria",
    email: r.email ?? null,
    telefone: r.telefone ?? null,
    nome_loja: r.nome_loja ?? null,
    faturamento_estimado: r.faturamento_estimado ?? null,
    onboarding_ok: r.onboarding_ok ?? false,
    modelo_entrega: (r.modelo_entrega as ModeloEntrega) ?? "plataforma",
    taxa_plataforma: r.taxa_plataforma ?? TAXA_PLATAFORMA_PADRAO,
    meta_lucro: r.meta_lucro ?? META_LUCRO_PADRAO,
    bloqueado: r.bloqueado ?? false,
    folga_pct: r.folga_pct ?? FOLGA_PADRAO_PCT,
    copos_mes: r.copos_mes ?? null,
    meta_mensal: r.meta_mensal ?? null,
    copo_principal: r.copo_principal ?? null,
    plataforma: r.plataforma ?? null,
    plano_plataforma: r.plano_plataforma ?? null,
  };
}

/**
 * Restaurante + gasto fixo do mês na forma que o motor entende. Existe
 * para nenhuma tela ter de lembrar quais campos o cálculo consome.
 */
export function paraLojaCalc(r: Restaurante, gastoFixoMes: number): LojaCalc {
  return {
    modeloEntrega: r.modelo_entrega,
    taxaPlataforma: r.taxa_plataforma,
    metaLucro: r.meta_lucro,
    folgaPct: r.folga_pct,
    gastoFixoMes,
    coposMes: r.copos_mes,
    metaMensal: r.meta_mensal,
  };
}

/**
 * Grava a escolha de app + plano. A taxa vai SEMPRE em taxa_plataforma com
 * modelo_entrega = 'plataforma': é o caminho em que o motor usa a taxa
 * gravada. ('propria' fixa 15,5 % e ignoraria a taxa do plano escolhido.)
 *
 * Sem a migração das colunas novas, grava só a taxa — o preço sai certo,
 * só o nome do app não fica guardado.
 */
export async function salvarPlataforma(
  id: string,
  plataforma: string,
  plano: string | null,
  taxaPct: number
): Promise<ErroBanco | null> {
  const base = { modelo_entrega: "plataforma", taxa_plataforma: taxaPct };
  const { error } = await supabase
    .from("restaurantes")
    .update({ ...base, plataforma, plano_plataforma: plano })
    .eq("id", id);
  if (!error) return null;
  if (!colunaFaltante(error)) return error;
  console.warn("[restaurante] falta rodar schema_plataforma.sql — gravando só a taxa.");
  const r = await supabase.from("restaurantes").update(base).eq("id", id);
  return r.error;
}

export async function marcarOnboardingOk(id: string): Promise<void> {
  await supabase.from("restaurantes").update({ onboarding_ok: true }).eq("id", id);
}

/** Nome da coluna citada num erro "coluna não existe" (PGRST204). */
function colunaFaltante(e: ErroBanco): string | null {
  const txt = `${e.message ?? ""} ${e.details ?? ""}`;
  if (e.code !== "PGRST204" && !/column .* does not exist|could not find/i.test(txt)) return null;
  const m = txt.match(/'([a-z_]+)'|column "([a-z_]+)"/i);
  return m?.[1] ?? m?.[2] ?? null;
}

/**
 * Upsert que sobrevive a migração pendente.
 *
 * Se o banco ainda não tem alguma coluna nova, o PostgREST recusa a linha
 * inteira. Em vez de deixar a conta sem registro — que quebra TODAS as telas
 * seguintes por chave estrangeira —, removemos a coluna citada no erro e
 * tentamos de novo. O usuário perde só aquele campo, não o acesso.
 */
async function upsertTolerante(payload: Record<string, unknown>): Promise<ErroBanco | null> {
  const atual = { ...payload };
  const opcoes = { onConflict: "id", ignoreDuplicates: true } as const;

  // Limite = nº de colunas opcionais; evita laço infinito em erro repetido.
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    const { error } = await supabase.from("restaurantes").upsert(atual, opcoes);
    if (!error) return null;

    const coluna = colunaFaltante(error);
    if (!coluna || !(coluna in atual) || coluna === "id") return error;

    console.warn(
      `[restaurante] coluna "${coluna}" não existe no banco — falta rodar a migração. ` +
        "Criando a conta sem esse campo para não travar o uso."
    );
    delete atual[coluna];
  }
  return null;
}
