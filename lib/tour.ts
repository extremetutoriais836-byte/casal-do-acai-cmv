/**
 * Tour guiado do primeiro acesso: passa pelas telas na ordem do app e, em
 * cada uma, escurece o resto, destaca o ponto certo e aponta com uma seta.
 *
 * Os alvos são marcados nas telas com `data-tour="..."`. Cada passo lista
 * alvos em ordem de preferência: vale o primeiro que estiver VISÍVEL (no
 * celular o menu lateral some e o alvo vira o botão do menu). O preferido
 * ganha um instante para aparecer (a tela pode estar carregando) antes de
 * o tour aceitar um alternativo. Sem nenhum, o passo vira um cartão no
 * centro — o tour nunca trava.
 */

import type { TutorialVideos } from "./config";
import { falar, VOCABULARIOS } from "./vocabulario";

export interface AlvoTour {
  id: string;
  /** Texto próprio quando este alvo é o escolhido (senão, o do passo). */
  texto?: string;
}

export interface PassoTour {
  /** Tela do passo; null = não muda de tela. */
  rota: string | null;
  alvos: AlvoTour[];
  etiqueta: string;
  titulo: string;
  texto: string;
  /** Vídeo opcional configurado no /admin. */
  video?: keyof TutorialVideos;
}

/** Os textos usam as marcas de `falar`. */
export const PASSOS_TOUR: PassoTour[] = [
  {
    rota: null,
    alvos: [],
    etiqueta: "Boas-vindas",
    titulo: "Vamos achar o preço certo {doSeu}",
    texto: "Em 1 minuto eu mostro onde fica cada coisa. São 4 passos, sempre nesta ordem.",
    video: "boas_vindas",
  },
  {
    rota: "/insumos",
    alvos: [
      { id: "cardapio-padrao" },
      {
        id: "form-insumo",
        texto: "Aqui ficam os ingredientes e embalagens que você compra. Diga como comprou, quanto pagou e, se for fruta, quanto rendeu. A conta aparece antes de salvar.",
      },
    ],
    etiqueta: "Passo 1 de 4",
    titulo: "O que você compra",
    texto: "{padraoCria}",
    video: "passo_1",
  },
  {
    rota: "/fichas",
    alvos: [
      { id: "copo-sempre-vai" },
      { id: "quadro-cardapio", texto: "Aqui ficam todos os itens do seu cardápio. Monte um de cada vez: o app mostra quantos já estão prontos e qual é o próximo." },
      {
        id: "titulo-pagina",
        texto: "Aqui você monta cada {copo}: o que sempre vai e os adicionais grátis.{padraoPronto}",
      },
    ],
    etiqueta: "Passo 2 de 4",
    titulo: "Monte cada {copo}",
    texto: "Quanto vai de {quantoVai} — e os adicionais grátis que o cliente escolhe. O custo aparece na hora.",
    video: "passo_2",
  },
  {
    rota: "/custos-fixos",
    alvos: [{ id: "loja-entrega" }],
    etiqueta: "Passo 3 de 4",
    titulo: "Conte como é a sua loja",
    texto: "Três perguntas: onde você vende (iFood, 99Food, Keeta, balcão), quanto gasta no mês e {quantos|quantas} {copos} vende.",
    video: "passo_3",
  },
  {
    rota: "/dashboard",
    alvos: [
      { id: "preco-ifood" },
      { id: "meta-copo", texto: "Diga quanto quer ganhar por {copo}. Com os passos 1 a 3 feitos, aqui embaixo aparece o preço de cada lugar." },
      {
        id: "titulo-pagina",
        texto: "Aqui aparece o preço de cada lugar onde você vende, já com a taxa e o seu lucro, assim que os passos 1 a 3 estiverem feitos.",
      },
    ],
    etiqueta: "Passo 4 de 4",
    titulo: "Seus preços",
    texto: "O número para digitar no cardápio de cada lugar onde você vende, já com a taxa dele e o seu lucro.",
    video: "passo_4",
  },
  {
    rota: null,
    alvos: [
      { id: "menu-consultar" },
      { id: "menu-mobile", texto: "Toque aqui para abrir o menu: os 4 passos, seu cardápio com a ficha técnica, seus bônus e sua assinatura." },
    ],
    etiqueta: "Pronto",
    titulo: "Tudo sempre à mão",
    texto: "No menu: seu cardápio com a ficha técnica de cada item, seus bônus para baixar e sua assinatura. Para rever, “Ver o tour guiado”.",
    video: "bonus",
  },
];

/**
 * Conta que segue as etapas em ordem faz o tour em duas partes: "inicio"
 * para em "O que você compra" (as outras telas estão fechadas) e "depois"
 * continua quando elas abrem.
 */
export type ParteTour = "completo" | "inicio" | "depois";

export function passosDoTour(parte: ParteTour, v = VOCABULARIOS.acaiteria): PassoTour[] {
  const t = (texto: string) => falar(v, texto);
  return partes(parte).map((p) => ({
    ...p,
    titulo: t(p.titulo),
    texto: t(p.texto),
    alvos: p.alvos.map((a) => (a.texto ? { ...a, texto: t(a.texto) } : a)),
  }));
}

function partes(parte: ParteTour): PassoTour[] {
  if (parte === "completo") return PASSOS_TOUR;
  const k = PASSOS_TOUR.findIndex((p) => p.rota === "/insumos");
  if (parte === "depois") return PASSOS_TOUR.slice(k + 1);
  return PASSOS_TOUR.slice(0, k + 1).map((p) =>
    p.rota === "/insumos"
      ? {
          ...p,
          texto: "{padraoTraz}",
        }
      : { ...p, texto: "São 4 passos, sempre nesta ordem. Você começa pelo que compra; os outros abrem em seguida." }
  );
}

/* ------------------------------------------------------------------ *
 *  Posição do balão e da seta
 * ------------------------------------------------------------------ */

export interface Retangulo {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface Posicao {
  /** O que fica destacado (alvo alto é recortado no topo). */
  destaque: Retangulo;
  lado: "abaixo" | "acima" | "centro";
  /** Balão: `top` (abaixo) ou `bottom` (acima), sempre em px da janela. */
  balao: { top?: number; bottom?: number; left: number; width: number };
  /** Seta: centro horizontal e topo; null quando o balão está no centro. */
  seta: { x: number; top: number; aponta: "cima" | "baixo" } | null;
}

const MARGEM = 16;
const FOLGA_DESTAQUE = 8;
const ESPACO_SETA = 52;
/** Altura que o balão precisa, com folga (texto de 3 linhas + botões). */
export const ALTURA_BALAO = 230;
const LARGURA_BALAO = 360;

function limitar(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Onde pôr o balão e a seta para um alvo, na janela de `vw` x `vh`.
 * Alvo mais alto que 45% da tela é destacado só no topo — o balão precisa
 * caber e a seta precisa apontar para algo visível.
 */
export function posicionar(alvo: Retangulo | null, vw: number, vh: number): Posicao {
  const width = Math.min(LARGURA_BALAO, vw - 2 * MARGEM);
  const leftCentro = (vw - width) / 2;
  if (!alvo) {
    return {
      destaque: { top: vh / 2, left: vw / 2, width: 0, height: 0 },
      lado: "centro",
      balao: { top: Math.max(MARGEM, (vh - ALTURA_BALAO) / 2), left: leftCentro, width },
      seta: null,
    };
  }

  const altura = Math.min(alvo.height, vh * 0.45);
  const destaque = {
    top: alvo.top - FOLGA_DESTAQUE,
    left: Math.max(4, alvo.left - FOLGA_DESTAQUE),
    width: Math.min(alvo.width + 2 * FOLGA_DESTAQUE, vw - 8),
    height: altura + 2 * FOLGA_DESTAQUE,
  };
  const baseDestaque = destaque.top + destaque.height;
  const centroX = limitar(alvo.left + alvo.width / 2, 28, vw - 28);
  const left = limitar(centroX - width / 2, MARGEM, vw - width - MARGEM);

  const cabeAbaixo = vh - baseDestaque >= ESPACO_SETA + ALTURA_BALAO;
  const cabeAcima = destaque.top >= ESPACO_SETA + ALTURA_BALAO;

  if (cabeAbaixo || !cabeAcima) {
    if (!cabeAbaixo) {
      // Não cabe nem em cima nem embaixo: balão no rodapé, sem seta.
      return {
        destaque,
        lado: "centro",
        balao: { bottom: MARGEM, left: leftCentro, width },
        seta: null,
      };
    }
    return {
      destaque,
      lado: "abaixo",
      balao: { top: baseDestaque + ESPACO_SETA, left, width },
      seta: { x: centroX, top: baseDestaque + 6, aponta: "cima" },
    };
  }
  return {
    destaque,
    lado: "acima",
    balao: { bottom: vh - destaque.top + ESPACO_SETA, left, width },
    seta: { x: centroX, top: destaque.top - ESPACO_SETA + 6, aponta: "baixo" },
  };
}
