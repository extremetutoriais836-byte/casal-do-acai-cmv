import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Assinatura mensal: quem pode usar o app, por quanto tempo, e quanto
 * custa o próximo mês.
 *
 *   1ª compra   R$ 49,90  -> 1 mês
 *   renovação   R$ 19,90  -> +1 mês, somado ao que ainda falta
 *
 * As funções de data e de acesso são puras (testadas sem banco) e servem
 * tanto ao servidor quanto à tela. `lerConfigCobranca` recebe o cliente de
 * quem chama — no servidor, o de service role.
 */

export interface ConfigCobranca {
  ativa: boolean;
  precoPrimeiroMes: number | null;
  precoRenovacao: number | null;
}

function preco(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" ? parseFloat(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

export async function lerConfigCobranca(cliente: SupabaseClient): Promise<ConfigCobranca> {
  const { data } = await cliente
    .from("config_app")
    .select("chave, valor")
    .in("chave", ["cobranca_ativa", "preco_primeiro_mes", "preco_renovacao"]);
  const m = new Map(((data ?? []) as { chave: string; valor: unknown }[]).map((r) => [r.chave, r.valor]));
  return {
    ativa: m.get("cobranca_ativa") === true,
    precoPrimeiroMes: preco(m.get("preco_primeiro_mes")),
    precoRenovacao: preco(m.get("preco_renovacao")),
  };
}

export interface SituacaoAcesso {
  acesso?: string | null;
  acesso_ate?: string | null;
  bloqueado?: boolean | null;
}

/**
 * A conta pode usar o app (e baixar os bônus) agora?
 *   bloqueada            -> não, nunca
 *   cobrança desligada   -> sim
 *   cortesia (liberado)  -> sim, sem prazo
 *   assinante            -> enquanto acesso_ate estiver no futuro
 */
export function temAcesso(
  r: SituacaoAcesso,
  cobranca: Pick<ConfigCobranca, "ativa">,
  agora: Date = new Date()
): boolean {
  if (r.bloqueado) return false;
  if (!cobranca.ativa) return true;
  if (r.acesso === "liberado") return true;
  return Boolean(r.acesso_ate) && new Date(r.acesso_ate as string).getTime() > agora.getTime();
}

function diasNoMes(ano: number, mes: number): number {
  return new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
}

/**
 * Soma meses de calendário. Dia que não existe no mês de destino cai no
 * último dia dele: 31/01 + 1 mês = 28/02 (ou 29), e não 03/03.
 */
export function somarMeses(d: Date, n: number): Date {
  const ano = d.getUTCFullYear();
  const mes = d.getUTCMonth() + n;
  const anoAlvo = ano + Math.floor(mes / 12);
  const mesAlvo = ((mes % 12) + 12) % 12;
  const dia = Math.min(d.getUTCDate(), diasNoMes(anoAlvo, mesAlvo));
  return new Date(
    Date.UTC(anoAlvo, mesAlvo, dia, d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds())
  );
}

/**
 * Validade depois de um pagamento: +1 mês a partir do que for MAIOR —
 * agora ou o vencimento atual. Assim, renovar antes de vencer não perde
 * nenhum dia, e renovar depois de vencido começa a contar de hoje.
 */
export function estenderUmMes(ateAtual: string | Date | null | undefined, agora: Date): Date {
  const atual = ateAtual ? new Date(ateAtual) : null;
  const base = atual && atual.getTime() > agora.getTime() ? atual : agora;
  return somarMeses(base, 1);
}

/**
 * Validade depois de um estorno: tira o mês que aquele pagamento deu. Se
 * isso cair no passado, o acesso acaba agora.
 */
export function reduzirUmMes(ateAtual: string | Date | null | undefined, agora: Date): Date {
  if (!ateAtual) return agora;
  const menos = somarMeses(new Date(ateAtual), -1);
  return menos.getTime() > agora.getTime() ? menos : agora;
}

/** Dias inteiros até vencer (0 = vence hoje; negativo = já venceu). */
export function diasRestantes(ate: string | Date | null | undefined, agora: Date = new Date()): number | null {
  if (!ate) return null;
  return Math.ceil((new Date(ate).getTime() - agora.getTime()) / 86_400_000);
}

export type TipoCompra = "primeira" | "renovacao";

/** Quem já pagou alguma vez renova; quem nunca pagou faz a primeira compra. */
export function tipoDaProximaCompra(jaPagouAlgumaVez: boolean): TipoCompra {
  return jaPagouAlgumaVez ? "renovacao" : "primeira";
}

export function precoDe(tipo: TipoCompra, c: ConfigCobranca): number | null {
  return tipo === "primeira" ? c.precoPrimeiroMes : c.precoRenovacao;
}
