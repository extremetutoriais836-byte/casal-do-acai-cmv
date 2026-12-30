"use client";

import type { User } from "@supabase/supabase-js";
import { carregarCanais, entregaPorItem, type Canal, type LinhaCanal } from "./canais";
import { ehPlataforma, type PlataformaId } from "./plataformas";
import type { Nicho } from "./categorias";
import { supabase } from "./supabase";
import { nichoDe } from "./vocabulario";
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
  /** 1 = a conta de sempre; 2 = a nova, pelo consumo. */
  regra_cmv: number;
  /** Folga sobre o custo dos ingredientes: a mão pesada na hora de servir. */
  folga_pct: number;
  /** Estimativa de copos vendidos no mês — rateia o gasto fixo. */
  copos_mes: number | null;
  /** O que a loja vende. Vazio no banco = açaiteria. */
  nicho: Nicho;
  /** Quanto o lojista quer tirar por mês, em reais. */
  meta_mensal: number | null;
  /** Ficha destacada no dashboard. */
  copo_principal: string | null;
  /**
   * 'liberado' = cortesia sem prazo; 'pendente' = vale `acesso_ate`.
   * Só o webhook do Asaas e o admin mudam.
   */
  acesso: "liberado" | "pendente";
  /** Assinatura paga até esta data (ISO). */
  acesso_ate: string | null;
  /** App de delivery escolhido em Minha loja; null = iFood (regra antiga). */
  plataforma: PlataformaId | null;
  /** Taxa total do app escolhido, em %; null = regra antiga. */
  taxa_entrega: number | null;
  /** Mensalidade no cartão: 'teste' | 'ativa' | 'cancelada'; null = nunca assinou no cartão. */
  assinatura_status: "teste" | "ativa" | "cancelada" | null;
  /** Fim dos dias grátis (ISO), para quem usou o teste. */
  teste_ate: string | null;
  /** Últimos 4 dígitos e bandeira do cartão da assinatura (só para exibir). */
  cartao_final: string | null;
  cartao_bandeira: string | null;
  /** Quantos itens disse que tem no cardápio; null = ainda não disse. */
  itens_cardapio: number | null;
  /** Quando tocou em "Agora não" na faixa que pergunta o número. */
  itens_cardapio_adiado_em: string | null;
  created_at: string | null;
  /** Quando tocou em "Já cadastrei tudo o que uso". */
  insumos_concluidos_em: string | null;
  /** Não mostrar o lembrete antes desta data. */
  lembrete_adiado_ate: string | null;
  /** Linhas de `canais_venda`; [] = conta nova que ainda não mexeu; null = não deu para ler. */
  canais: LinhaCanal[] | null;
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
    "Minha loja";

  // Cria se não existir (id = auth.uid()). ignoreDuplicates evita corrida.
  const meta = user.user_metadata ?? {};
  const payload: Record<string, unknown> = {
    id: user.id,
    nome,
    email: user.email ?? null,
    telefone: (meta.telefone as string | undefined) ?? null,
    nome_loja: (meta.nome_loja as string | undefined)?.trim() || nome,
    ...(meta.nicho ? { nicho: nichoDe(meta.nicho) } : {}),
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
  const lerCanais = carregarCanais(supabase, id);
  const { data } = await supabase
    .from("restaurantes")
    .select(
      "id, nome, nome_loja, email, telefone, faturamento_estimado, onboarding_ok, " +
        "modelo_entrega, taxa_plataforma, meta_lucro, bloqueado, " +
        "folga_pct, copos_mes, meta_mensal, copo_principal, acesso, acesso_ate, " +
        "assinatura_status, teste_ate, cartao_final, cartao_bandeira, plataforma, taxa_entrega, " +
        "itens_cardapio, itens_cardapio_adiado_em, created_at, insumos_concluidos_em, lembrete_adiado_ate, regra_cmv, nicho"
    )
    .eq("id", id)
    .single();

  const r = (data ?? {}) as Partial<Restaurante>;
  return {
    id,
    canais: await lerCanais,
    nome: r.nome ?? "Minha loja",
    email: r.email ?? null,
    telefone: r.telefone ?? null,
    nome_loja: r.nome_loja ?? null,
    faturamento_estimado: r.faturamento_estimado ?? null,
    onboarding_ok: r.onboarding_ok ?? false,
    modelo_entrega: (r.modelo_entrega as ModeloEntrega) ?? "plataforma",
    taxa_plataforma: r.taxa_plataforma ?? TAXA_PLATAFORMA_PADRAO,
    meta_lucro: r.meta_lucro ?? META_LUCRO_PADRAO,
    bloqueado: r.bloqueado ?? false,
    regra_cmv: r.regra_cmv === 2 ? 2 : 1,
    folga_pct: r.folga_pct ?? FOLGA_PADRAO_PCT,
    copos_mes: r.copos_mes ?? null,
    nicho: nichoDe(r.nicho),
    meta_mensal: r.meta_mensal ?? null,
    copo_principal: r.copo_principal ?? null,
    // Coluna ausente (migração pendente) = comportamento antigo: liberado.
    acesso: r.acesso === "pendente" ? "pendente" : "liberado",
    acesso_ate: r.acesso_ate ?? null,
    assinatura_status: r.assinatura_status ?? null,
    teste_ate: r.teste_ate ?? null,
    cartao_final: r.cartao_final ?? null,
    cartao_bandeira: r.cartao_bandeira ?? null,
    itens_cardapio: r.itens_cardapio ?? null,
    itens_cardapio_adiado_em: r.itens_cardapio_adiado_em ?? null,
    created_at: r.created_at ?? null,
    insumos_concluidos_em: r.insumos_concluidos_em ?? null,
    lembrete_adiado_ate: r.lembrete_adiado_ate ?? null,
    plataforma: ehPlataforma(r.plataforma) ? r.plataforma : null,
    taxa_entrega: r.taxa_entrega != null && Number.isFinite(Number(r.taxa_entrega)) ? Number(r.taxa_entrega) : null,
  };
}

/**
 * Restaurante + gasto fixo do mês + canal de venda, na forma que o motor
 * entende. Existe para nenhuma tela ter de lembrar quais campos o cálculo
 * consome. O canal vem de `useApp()`: `principal` ou um de `canais`.
 */
export function paraLojaCalc(r: Restaurante, gastoFixoMes: number, canal: Canal): LojaCalc {
  return {
    modeloEntrega: r.modelo_entrega,
    taxaPlataforma: r.taxa_plataforma,
    taxaApp: canal.taxa,
    entregaPorItem: entregaPorItem(canal),
    descontoPct: canal.descontoPct,
    metaLucro: r.meta_lucro,
    regraCmv: r.regra_cmv === 2 ? 2 : 1,
    folgaPct: r.folga_pct,
    gastoFixoMes,
    coposMes: r.copos_mes,
    metaMensal: r.meta_mensal,
  };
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
