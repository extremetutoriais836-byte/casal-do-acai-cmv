/**
 * Ajuda no lugar da dúvida (Etapa 4). Módulo puro: os textos do "?", o vídeo
 * de cada um e os links de WhatsApp da Locus.
 */

import type { TutorialVideos } from "./config";
import { numeroWhatsApp } from "./lembrete";

export type ChaveAjuda = "pacote" | "gramas" | "embalagem" | "lucro" | "balcao" | "gastos";

/** Os textos usam as marcas de `falar`. `video` é a chave em `config_app.tutorial_videos`. */
export const AJUDAS: Record<ChaveAjuda, { titulo: string; texto: string; video: keyof TutorialVideos; onde: string }> = {
  pacote: {
    titulo: "Como dizer o que você comprou",
    texto:
      "Diga o que veio da loja e quanto pagou no total. Uma caixa de 10 kg por R$ 100 dá R$ 10 o quilo. Fruta por dúzia ou por unidade precisa também do peso sem casca: é ele que vai para {o|a} {copo}.",
    video: "ajuda_pacote",
    onde: "Ingrediente: pacote e quantidade",
  },
  gramas: {
    titulo: "Quantos gramas vão n{o|a} {copo}",
    texto:
      "Pese uma vez cada coisa que vai n{o|a} {copo} e anote. {conta} Está sem balança? Comece com uma estimativa e acerte depois.",
    video: "ajuda_gramas",
    onde: "Montagem: gramas",
  },
  embalagem: {
    titulo: "O que entra de embalagem",
    texto:
      "O que vai em cada {copo}: {embalagens}. O que vai em cada pedido, como a sacola, também entra. Se saem {dois|duas} {copos} em cada sacola, conte 0,5 sacola em cada {um|uma}.",
    video: "ajuda_embalagem",
    onde: "Montagem: embalagem",
  },
  lucro: {
    titulo: "Quanto sobra para você",
    texto:
      "É em reais, em cada {copo} {vendido|vendida}, já pagos {o|a} {copo}, a taxa e a parte do aluguel. Não é porcentagem, não é a meta do dia e não é o preço d{o|a} {copo}.",
    video: "ajuda_lucro",
    onde: "Lucro: quanto sobra",
  },
  balcao: {
    titulo: "Por que o preço do aplicativo é maior?",
    texto:
      "O aplicativo fica com uma parte de cada venda. Para sobrar o mesmo para você, o preço lá precisa ser maior. No balcão essa parte não existe, ou é só a da maquininha.",
    video: "ajuda_balcao",
    onde: "Resultado: balcão e aplicativo",
  },
  gastos: {
    titulo: "O que é gasto da loja",
    texto:
      "É o que você paga para a loja funcionar, mesmo sem vender nada: aluguel, luz, internet, ajudante. Gasto de casa não entra. Se você trabalha em casa, conte só a parte da loja. A gente divide pel{os|as} {copos} do mês para saber quanto pesa em cada {um|uma}.",
    video: "ajuda_gastos",
    onde: "Minha loja: gastos do mês",
  },
};

/**
 * O ID do vídeo, a partir do ID ou do endereço inteiro copiado do YouTube.
 * null = vazio ou não reconhecido: a tela não mostra nada, em vez de um
 * vídeo quebrado.
 */
export function idDoVideo(texto: string | null | undefined): string | null {
  const t = (texto ?? "").trim();
  if (/^[\w-]{11}$/.test(t)) return t;
  const m = t.match(
    /^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:embed\/|shorts\/|live\/|watch\?(?:[^#\s]*&)?v=))([\w-]{11})(?![\w-])/i
  );
  return m?.[1] ?? null;
}

/** Toca dentro da página, sem cookie de propaganda. */
export function enderecoDoVideo(id: string): string {
  return `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`;
}

export interface ConviteGestao {
  titulo: string;
  texto: string;
}

export function lerConvite(v: unknown): ConviteGestao | null {
  if (typeof v !== "object" || v === null) return null;
  const { titulo, texto } = v as Record<string, unknown>;
  if (typeof titulo !== "string" || typeof texto !== "string" || !titulo.trim() || !texto.trim()) return null;
  return { titulo: titulo.trim(), texto: texto.trim() };
}

/** Conversa com a Locus, já com a primeira frase. null = número não configurado. */
export function linkDaLocus(numero: string | null, assunto: "ajuda" | "gestao", nomeLoja?: string | null): string | null {
  const n = numeroWhatsApp(numero);
  if (!n) return null;
  const loja = nomeLoja?.trim() ? ` Sou da loja ${nomeLoja.trim()}.` : "";
  const frase =
    assunto === "ajuda"
      ? `Oi! Preciso de ajuda na Calculadora de CMV.${loja}`
      : `Oi! Quero saber mais sobre a gestão da Locus.${loja}`;
  return `https://wa.me/${n}?text=${encodeURIComponent(frase)}`;
}
