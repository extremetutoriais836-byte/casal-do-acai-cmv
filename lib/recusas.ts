import type { SupabaseClient } from "@supabase/supabase-js";
import { ErroAsaas } from "./asaas";
import { numeroWhatsApp } from "./lembrete";

/**
 * SERVER-ONLY (usa lib/asaas). Por que o cartão não passou: guarda o que o
 * Asaas respondeu e explica para a equipe. Nunca guarda dado do cartão.
 */

export interface Recusa {
  status: number | null;
  codigo: string | null;
  motivo: string;
}

export const SEM_RESPOSTA = "O Asaas não respondeu, ou o app falhou no meio.";

/** Some com número comprido e e-mail: a mensagem é do Asaas, e pode repetir o que foi digitado. */
function limpar(texto: string): string {
  return texto
    .replace(/\S+@\S+/g, "•••")
    .replace(/\d(?:[\s./-]?\d){3,}/g, "•••")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

/** O erro do checkout -> o que se pode guardar. */
export function recusaDe(e: unknown): Recusa {
  // Fora do Asaas a mensagem pode trazer qualquer coisa: fica só no log.
  if (!(e instanceof ErroAsaas)) return { status: null, codigo: null, motivo: SEM_RESPOSTA };
  return {
    status: e.status,
    codigo: limpar(e.erros.find((x) => x.code)?.code ?? "").slice(0, 60) || null,
    motivo: limpar(e.message) || `HTTP ${e.status}`,
  };
}

/** Grava a recusa. Se não der, só avisa no log: nunca muda a resposta do lojista. */
export async function anotarRecusa(admin: SupabaseClient, conta: string, e: unknown): Promise<void> {
  try {
    const { error } = await admin.from("recusas_cartao").insert({ restaurante_id: conta, ...recusaDe(e) });
    if (error) console.error("[recusas] não anotou:", error.message);
  } catch (falha) {
    console.error("[recusas] não anotou:", String(falha));
  }
}

/** O que a equipe faz com cada recusa. */
export function oQueFazer(r: Recusa): string {
  const m = r.motivo.toLowerCase();
  if (r.status === null || r.status >= 500) return "Tentar de novo mais tarde. Se repetir, falar com o suporte do Asaas.";
  if (r.status === 401 || r.status === 403) return "É a nossa conta no Asaas, não o cartão. Use “Testar conexão com o Asaas”, aqui embaixo.";
  if (/cpf|cnpj/.test(m)) return "Conferir o CPF ou CNPJ do dono do cartão.";
  if (/cep|endere/.test(m)) return "Conferir o CEP e o número do endereço da fatura.";
  if (/segurança|cvv|ccv/.test(m)) return "Conferir o código de trás do cartão.";
  if (/mail/.test(m)) return "A conta está sem e-mail válido.";
  if (/não autorizad|recusad|negad|saldo|limite/.test(m)) {
    return "O banco não aprovou. Pedir para liberar compra online no app do banco, conferir se é crédito, ou usar outro cartão.";
  }
  return "Conferir os dados com a loja. Se repetir, falar com o suporte do Asaas.";
}

export interface LojaComRecusa {
  id: string;
  nome: string;
  /** Link do WhatsApp com a mensagem pronta; null = sem número. */
  link: string | null;
  vezes: number;
  /** A última tentativa. */
  em: string;
  /** null = tentou antes de o app guardar o motivo. */
  motivo: string | null;
  fazer: string;
}

export interface ContaDoCartao {
  id: string;
  nome: string;
  telefone: string | null;
  acesso: string;
  bloqueado: boolean;
  assinatura_status: string | null;
  cartao_tentativas: number | null;
  cartao_tentativa_em: string | null;
}

/** Uma linha por loja que tentou e ainda está sem assinatura, a mais recente primeiro. */
export function lojasComRecusa(
  contas: ContaDoCartao[],
  recusas: (Recusa & { restaurante_id: string; criado_em: string })[]
): LojaComRecusa[] {
  return contas
    .flatMap((c): LojaComRecusa[] => {
      const resolvida = c.assinatura_status === "teste" || c.assinatura_status === "ativa";
      if (resolvida || c.bloqueado || c.acesso === "liberado") return [];
      const dela = recusas
        .filter((r) => r.restaurante_id === c.id)
        .sort((a, b) => Date.parse(b.criado_em) - Date.parse(a.criado_em));
      const n = numeroWhatsApp(c.telefone);
      const base = {
        id: c.id,
        nome: c.nome,
        link:
          n &&
          `https://wa.me/${n}?text=${encodeURIComponent(
            `Oi, ${c.nome.trim()}! Aqui é da Locus, da Calculadora de CMV. Vi que o seu cartão não passou no aplicativo. Quer ajuda para resolver? Não precisa me mandar nenhum dado do cartão.`
          )}`,
      };
      if (dela[0]) {
        return [{ ...base, vezes: dela.length, em: dela[0].criado_em, motivo: dela[0].motivo, fazer: oQueFazer(dela[0]) }];
      }
      if (!c.cartao_tentativas || !c.cartao_tentativa_em) return [];
      return [
        { ...base, vezes: c.cartao_tentativas, em: c.cartao_tentativa_em, motivo: null, fazer: "Perguntar à loja qual mensagem apareceu." },
      ];
    })
    .sort((a, b) => Date.parse(b.em) - Date.parse(a.em));
}
