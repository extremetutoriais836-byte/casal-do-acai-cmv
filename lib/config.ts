import type { SupabaseClient } from "@supabase/supabase-js";
import type { FaixaCmv } from "./calculo";
import { diasTesteDe } from "./acesso";
import { lerConvite, type ConviteGestao } from "./ajuda";
import { numeroWhatsApp } from "./lembrete";
import { mesclarTaxas, TAXAS_PLATAFORMAS_PADRAO, type TaxasPlataformas } from "./plataformas";
import { mesclarPesos, PESOS_MEDIOS_PADRAO, type PesoMedio } from "./compra";
import { FAIXAS_INSUMO_PADRAO, mesclarFaixas, type FaixaInsumo } from "./sanidade";

/** Espelho tipado da tabela config_app (chave-valor). */

export interface TutorialVideos {
  boas_vindas: string | null;
  passo_1: string | null;
  passo_2: string | null;
  passo_3: string | null;
  passo_4: string | null;
  /** Slide dos bônus. Pode faltar em config gravada antes dele existir. */
  bonus?: string | null;
  /** Vídeos do "?" ao lado dos campos (lib/ajuda.ts). */
  ajuda_pacote?: string | null;
  ajuda_gramas?: string | null;
  ajuda_embalagem?: string | null;
  ajuda_lucro?: string | null;
  ajuda_balcao?: string | null;
  ajuda_gastos?: string | null;
}

export interface TaxasEntrega {
  propria: number;
  plataforma: number;
}

export interface ConfigApp {
  tutorialVideos: TutorialVideos;
  faixasCmv: FaixaCmv[];
  taxasEntrega: TaxasEntrega;
  metaLucroPadrao: number;
  /** Conta nova só usa o app depois de pagar (checkout Asaas). */
  cobrancaAtiva: boolean;
  /** Primeira compra (1 mês), em reais. null = vendas ainda não abertas. */
  precoPrimeiroMes: number | null;
  /** Mensalidade (cartão, renovação automática), em reais. */
  precoRenovacao: number | null;
  /** Dias grátis antes da 1ª mensalidade. */
  diasTeste: number;
  /** Taxa de referência por app de delivery e plano (null = não divulgada). */
  taxasPlataformas: TaxasPlataformas;
  /** Faixas de conferência do custo dos ingredientes (só alerta, nunca bloqueia). */
  faixasInsumo: FaixaInsumo[];
  /** Peso médio sem casca de uma unidade, para quem não tem balança. */
  pesosMedios: PesoMedio[];
  /** Conta criada a partir desta data vê a pergunta "Quantos itens você tem?". */
  itensCardapioDesde: string | null;
  /** Conta criada a partir desta data só abre os copos depois dos ingredientes. */
  etapasEmOrdemDesde: string | null;
  /** "Faltam 8 dos seus 10 itens" nos dias 2, 5 e 10. */
  lembretesAtivos: boolean;
  /** WhatsApp da Locus, só dígitos com 55; null = sem botão de ajuda. */
  whatsappAjuda: string | null;
  /** Convite para a gestão da Locus, em Seus preços; null = não aparece. */
  conviteGestao: ConviteGestao | null;
}

export const CONFIG_PADRAO: ConfigApp = {
  tutorialVideos: {
    boas_vindas: null,
    passo_1: null,
    passo_2: null,
    passo_3: null,
    passo_4: null,
    bonus: null,
  },
  faixasCmv: [
    { tamanho: "300 ml", ideal: 4.5, teto: 6.0 },
    { tamanho: "400 ml", ideal: 6.3, teto: 7.6 },
    { tamanho: "500 ml", ideal: 7.95, teto: 9.0 },
    { tamanho: "700 ml", ideal: 11.3, teto: 13.0 },
    { tamanho: "1 litro", ideal: 16.5, teto: 17.5 },
  ],
  taxasEntrega: { propria: 15.5, plataforma: 30.0 },
  metaLucroPadrao: 4.0,
  cobrancaAtiva: false,
  precoPrimeiroMes: null,
  precoRenovacao: null,
  diasTeste: 7,
  taxasPlataformas: TAXAS_PLATAFORMAS_PADRAO,
  faixasInsumo: FAIXAS_INSUMO_PADRAO,
  pesosMedios: PESOS_MEDIOS_PADRAO,
  itensCardapioDesde: null,
  etapasEmOrdemDesde: null,
  lembretesAtivos: false,
  whatsappAjuda: null,
  conviteGestao: null,
};

/**
 * Lê todas as chaves de config_app e cai no padrão quando ausentes
 * (ex.: migração schema_config.sql ainda não rodada). Nunca quebra a tela.
 */
export async function getConfigApp(client: SupabaseClient): Promise<ConfigApp> {
  try {
    const { data, error } = await client.from("config_app").select("chave, valor");
    if (error || !data) return CONFIG_PADRAO;

    const map = new Map<string, unknown>();
    for (const row of data as { chave: string; valor: unknown }[]) {
      map.set(row.chave, row.valor);
    }

    return {
      tutorialVideos:
        (map.get("tutorial_videos") as TutorialVideos) ?? CONFIG_PADRAO.tutorialVideos,
      faixasCmv: (map.get("faixas_cmv") as FaixaCmv[]) ?? CONFIG_PADRAO.faixasCmv,
      taxasEntrega:
        (map.get("taxas_entrega") as TaxasEntrega) ?? CONFIG_PADRAO.taxasEntrega,
      metaLucroPadrao:
        parseNumeroJsonb(map.get("meta_lucro_padrao")) ?? CONFIG_PADRAO.metaLucroPadrao,
      cobrancaAtiva: map.get("cobranca_ativa") === true,
      precoPrimeiroMes: parseNumeroJsonb(map.get("preco_primeiro_mes")),
      precoRenovacao: parseNumeroJsonb(map.get("preco_renovacao")),
      diasTeste: diasTesteDe(map.get("dias_teste")),
      taxasPlataformas: mesclarTaxas(map.get("taxas_plataformas")),
      faixasInsumo: mesclarFaixas(map.get("faixas_insumo")),
      pesosMedios: mesclarPesos(map.get("pesos_medios")),
      itensCardapioDesde: dataOuNull(map.get("itens_cardapio_desde")),
      etapasEmOrdemDesde: dataOuNull(map.get("etapas_em_ordem_desde")),
      lembretesAtivos: map.get("lembretes_ativos") === true,
      whatsappAjuda: numeroWhatsApp(typeof map.get("whatsapp_ajuda") === "string" ? (map.get("whatsapp_ajuda") as string) : null),
      conviteGestao: lerConvite(map.get("convite_gestao")),
    };
  } catch {
    return CONFIG_PADRAO;
  }
}

function dataOuNull(v: unknown): string | null {
  return typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null;
}

function parseNumeroJsonb(v: unknown): number | null {
  if (typeof v === "number") return v;
  if (typeof v === "string") {
    const n = parseFloat(v);
    return Number.isNaN(n) ? null : n;
  }
  return null;
}
