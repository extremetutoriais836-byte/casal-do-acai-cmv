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
  /** Dias grátis antes da primeira mensalidade no cartão. */
  diasTeste: number;
}

export const DIAS_TESTE_PADRAO = 7;
/** Teto dos dias grátis, no painel, nos links e nos dias extras. */
export const MAX_DIAS_TESTE = 90;

function preco(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" ? parseFloat(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

export async function lerConfigCobranca(cliente: SupabaseClient): Promise<ConfigCobranca> {
  const { data } = await cliente
    .from("config_app")
    .select("chave, valor")
    .in("chave", ["cobranca_ativa", "preco_primeiro_mes", "preco_renovacao", "dias_teste"]);
  const m = new Map(((data ?? []) as { chave: string; valor: unknown }[]).map((r) => [r.chave, r.valor]));
  return {
    ativa: m.get("cobranca_ativa") === true,
    precoPrimeiroMes: preco(m.get("preco_primeiro_mes")),
    precoRenovacao: preco(m.get("preco_renovacao")),
    diasTeste: diasTesteDe(m.get("dias_teste")),
  };
}

/** dias_teste do config: inteiro de 0 a 90; fora disso, o padrão (7). */
export function diasTesteDe(v: unknown): number {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isInteger(n) && n >= 0 && n <= MAX_DIAS_TESTE ? n : DIAS_TESTE_PADRAO;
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

/* ------------------------------------------------------------------ *
 *  Teste grátis com cartão
 * ------------------------------------------------------------------ */

/**
 * O acesso do teste vai 1 dia além da data da 1ª cobrança: o Asaas cobra o
 * cartão no dia do vencimento e o aviso de pagamento pode chegar horas
 * depois — sem essa folga, o lojista veria a tela de pagamento à toa.
 */
export const FOLGA_COBRANCA_DIAS = 1;

export interface PrazosTeste {
  /** Fim dos dias grátis (o que a tela mostra). */
  testeAte: Date;
  /** Até quando o app fica aberto: fim do teste + folga da cobrança. */
  acessoAte: Date;
}

export function prazosDoTeste(agora: Date, dias: number): PrazosTeste {
  const testeAte = new Date(agora.getTime() + dias * 86_400_000);
  return { testeAte, acessoAte: new Date(testeAte.getTime() + FOLGA_COBRANCA_DIAS * 86_400_000) };
}

/**
 * Quem ganha os dias grátis: quem nunca pagou, nunca usou o teste nesta
 * conta e não usou com o mesmo CPF/CNPJ em outra conta. Os outros assinam
 * com a primeira mensalidade cobrada na hora.
 */
export function podeUsarTeste(s: {
  pagouAlgumaVez: boolean;
  testeAte: string | null | undefined;
  documentoJaUsouTeste: boolean;
  diasTeste: number;
}): boolean {
  return s.diasTeste > 0 && !s.pagouAlgumaVez && !s.testeAte && !s.documentoJaUsouTeste;
}

/**
 * Os bônus (PDFs) saem só depois do 1º pagamento: no teste grátis o
 * lojista usa a calculadora inteira, mas não leva os e-books e cancela.
 * Cortesia e cobrança desligada continuam com tudo liberado.
 */
export function bonusLiberado(
  r: SituacaoAcesso,
  cobranca: Pick<ConfigCobranca, "ativa">,
  pagouAlgumaVez: boolean,
  agora: Date = new Date()
): boolean {
  if (!temAcesso(r, cobranca, agora)) return false;
  if (!cobranca.ativa || r.acesso === "liberado") return true;
  return pagouAlgumaVez;
}

/* O freio de tentativas de cartão mora no banco (reservar_checkout, em
 * schema_seguranca.sql): lido e gravado num passo só, não há como furá-lo
 * mandando vários envios ao mesmo tempo. */

/**
 * Soma dias grátis à validade: conta do que for MAIOR — agora ou o fim
 * atual. Quem ainda tem acesso não perde nada; quem já perdeu volta hoje.
 */
export function somarDias(ateAtual: string | Date | null | undefined, dias: number, agora: Date): Date {
  const atual = ateAtual ? new Date(ateAtual).getTime() : 0;
  return new Date(Math.max(atual, agora.getTime()) + dias * 86_400_000);
}

/**
 * Em quantos dias cobrar quem cadastra o cartão agora. Ninguém é cobrado
 * enquanto ainda tem acesso: nem quem ganhou dias, nem quem já pagou o mês.
 * Os dias do teste e os que faltam NÃO se somam: vale o maior.
 * `diasTeste` = 0 para quem não tem direito ao teste.
 */
export function diasAteCobranca(diasTeste: number, acessoAte: string | null | undefined, agora: Date): number {
  return Math.max(0, diasTeste, diasRestantes(acessoAte, agora) ?? 0);
}
