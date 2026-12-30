/**
 * Lembrete para quem parou (Etapa 2G). Módulo puro; as contas são em dias de
 * calendário de Brasília, com o relógio como argumento.
 *
 * No app: nos dias 2, 5 e 10 desde o cadastro, enquanto faltar item. Quem não
 * abriu no dia vê na próxima visita. Mostrar já conta: `lembrete_adiado_ate`
 * passa para o próximo dia da lista, e "Me lembre amanhã" troca por amanhã.
 * São três avisos no total, mais os que a própria pessoa pedir.
 */

import { temAcesso, type SituacaoAcesso } from "./acesso";
import { etapasFechadas } from "./conferencia";
import { somenteDigitos } from "./format";
import { diasDesdeVisita } from "./visita";
import { falar, vocabulario } from "./vocabulario";

export const DIAS_LEMBRETE = [2, 5, 10];

/** Depois do último lembrete. */
const NUNCA_MAIS = "9999-12-31T00:00:00.000Z";
const DIA = 86_400_000;

/** Meia-noite de Brasília, `dias` dias depois de `d` (sem horário de verão desde 2019). */
function meiaNoite(d: Date, dias: number): string {
  const dia = d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  return new Date(Date.parse(`${dia}T00:00:00-03:00`) + dias * DIA).toISOString();
}

export function amanha(agora: Date): string {
  return meiaNoite(agora, 1);
}

export interface ContaLembrete {
  created_at: string | null;
  lembrete_adiado_ate: string | null;
}

export function deveLembrar(
  r: ContaLembrete,
  cardapio: { montados: number; total: number } | null,
  agora: Date
): boolean {
  if (!cardapio || cardapio.montados >= cardapio.total) return false;
  const dias = diasDesdeVisita(r.created_at, agora);
  if (dias === null || dias < DIAS_LEMBRETE[0]) return false;
  return !r.lembrete_adiado_ate || Date.parse(r.lembrete_adiado_ate) <= agora.getTime();
}

/** Quando mostrar de novo, depois de ter mostrado agora. */
export function depoisDeMostrar(created_at: string, agora: Date): string {
  const dias = diasDesdeVisita(created_at, agora) ?? 0;
  const proximo = DIAS_LEMBRETE.find((d) => d > dias);
  return proximo === undefined ? NUNCA_MAIS : meiaNoite(new Date(created_at), proximo);
}

/** "Faltam 8 dos seus 10 itens" */
export function textoFaltam(c: { montados: number; total: number }): string {
  const n = c.total - c.montados;
  return n === 1 ? `Falta 1 dos seus ${c.total} itens` : `Faltam ${n} dos seus ${c.total} itens`;
}

/* ------------------------------------------------------------------ *
 *  Painel: "Quem parou no meio"
 * ------------------------------------------------------------------ */

export type EtapaParada = "assinatura" | "compra" | "copos" | "loja";

export const NOME_ETAPA: Record<EtapaParada, string> = {
  assinatura: "Ainda não assinou",
  compra: "O que você compra",
  copos: "O que vai em cada copo",
  loja: "Minha loja",
};

export interface ContaParada extends SituacaoAcesso {
  created_at: string | null;
  insumos_concluidos_em: string | null;
  copos_mes: number | null;
  itens_cardapio: number | null;
  insumos: number;
  montados: number;
  total: number;
}

/** Em que etapa a conta parou. null = terminou, ou não é caso de ajuda. */
export function etapaParada(
  c: ContaParada,
  config: { cobrancaAtiva: boolean; etapasEmOrdemDesde: string | null },
  agora: Date
): EtapaParada | null {
  if (c.bloqueado) return null;
  if (!temAcesso(c, { ativa: config.cobrancaAtiva }, agora)) {
    // Assinatura que venceu é cobrança, não dúvida de uso.
    return c.acesso_ate ? null : "assinatura";
  }
  if (c.insumos === 0 || etapasFechadas(c, config.etapasEmOrdemDesde)) return "compra";
  if (c.montados === 0 || (c.itens_cardapio !== null && c.montados < c.total)) return "copos";
  return c.copos_mes ? null : "loja";
}

export interface LojaParada {
  id: string;
  nome: string;
  telefone: string | null;
  etapa: EtapaParada;
  nicho?: string | null;
  /** Dias de uso, desde o cadastro. */
  dias: number;
  insumos: number;
  montados: number;
  total: number;
  /** Disse quantos itens tem no cardápio? */
  declarou: boolean;
  /** Tocou em "Travei" e ninguém chamou depois. */
  pediuAjudaEm: string | null;
  chamada: { em: string; por: string } | null;
}

/** Quem pediu ajuda vem antes; depois, mais dias e menos itens. */
export function ordenarParadas(l: LojaParada[]): LojaParada[] {
  return [...l].sort(
    (a, b) =>
      Number(Boolean(b.pediuAjudaEm)) - Number(Boolean(a.pediuAjudaEm)) || b.dias - a.dias || a.montados - b.montados
  );
}

/** Número que o wa.me aceita (55 + DDD + telefone), ou null = "sem WhatsApp". */
export function numeroWhatsApp(telefone: string | null | undefined): string | null {
  const d = somenteDigitos(telefone ?? "");
  return /^55[1-9]\d{9,10}$/.test(d) ? d : null;
}

/** Mensagem pronta para a pessoa da Locus revisar e enviar. Nada sai sozinho. */
export function mensagemPara(l: LojaParada): string {
  const t = (texto: string) => falar(vocabulario(l.nicho), texto);
  const oi = `Oi, ${l.nome.trim()}! Aqui é da Locus, da Calculadora de CMV.`;
  if (l.pediuAjudaEm) return `${oi} Vi que você pediu ajuda no aplicativo. Em que parte você travou?`;
  switch (l.etapa) {
    case "assinatura":
      return `${oi} Vi que você criou sua conta e ainda não começou a usar. Ficou alguma dúvida?`;
    case "compra":
      return l.insumos === 0
        ? `${oi} Vi que você ainda não cadastrou o que compra. Quer ajuda para começar?`
        : `${oi} Vi que você começou a cadastrar o que compra. Quer ajuda para terminar?`;
    case "copos":
      return l.declarou && l.montados > 0
        ? `${oi} Você já montou ${l.montados} dos seus ${l.total} itens. Quer ajuda para montar os que faltam?`
        : `${oi} Vi que você já cadastrou o que compra e falta montar ${t("{os|as} {copos}. Quer ajuda com {o primeiro|a primeira}?")}`;
    case "loja":
      return `${oi} ${t("{Seus|Suas} {copos} já estão {montados|montadas}. Falta dizer quanto você gasta e {quantos|quantas} {copos} vende por mês, para o preço sair certo.")} Quer ajuda?`;
  }
}

export function linkChamar(l: LojaParada): string | null {
  const n = numeroWhatsApp(l.telefone);
  return n && `https://wa.me/${n}?text=${encodeURIComponent(mensagemPara(l))}`;
}
