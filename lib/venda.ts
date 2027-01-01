/**
 * Os textos da página de venda (Etapa 5C). Módulo puro.
 *
 * "/" fala com qualquer loja de delivery; "/para/hamburguer" e as outras
 * falam com um ramo só, com o exemplo dele. Dá para usar o endereço certo em
 * cada anúncio. Nada aqui promete a um ramo o que só existe em outro.
 */

import { EXEMPLOS, type ExemploVenda, type Ramo } from "./exemploVenda";
import { brl } from "./format";
import { falar, VOCABULARIOS, type Vocabulario } from "./vocabulario";

export const RAMOS: { slug: string; ramo: Ramo; loja: string; publico: string }[] = [
  { slug: "acai", ramo: "acaiteria", loja: "açaiteria", publico: "Para quem vende açaí no iFood, 99Food e Keeta" },
  { slug: "hamburguer", ramo: "hamburgueria", loja: "hamburgueria", publico: "Para quem vende hambúrguer no iFood, 99Food e Keeta" },
  { slug: "marmita", ramo: "marmitaria", loja: "marmitaria", publico: "Para quem vende marmita no iFood, 99Food e Keeta" },
  { slug: "pizza", ramo: "pizzaria", loja: "pizzaria", publico: "Para quem vende pizza no iFood, 99Food e Keeta" },
];

export function ramoDoSlug(slug: string): Ramo | null {
  return RAMOS.find((r) => r.slug === slug)?.ramo ?? null;
}

export interface TextosVenda {
  tituloAba: string;
  descricao: string;
  publico: string;
  manchete: string;
  apoio: string;
  problema: string;
  cardapioPronto: string;
  passoMontagem: { titulo: string; texto: string };
  passoLoja: string;
  antes: string[];
  depois: string[];
  perguntas: { p: string; r: string }[];
  bonusApoio: string;
  bonusLinha: string;
  final: string;
  /** Endereço do cadastro, já com o ramo marcado. */
  cadastro: string;
  exemplo: ExemploVenda;
  /** Palavras do exemplo ("por copo", "por pizza"). */
  vocab: Vocabulario;
}

/** As palavras da página geral: o produto é "item". */
const GERAL: Vocabulario = { ...VOCABULARIOS.outro, copo: "item", copos: "itens" };

export function textosVenda(ramo: Ramo | null): TextosVenda {
  const info = RAMOS.find((r) => r.ramo === ramo);
  const v = ramo ? VOCABULARIOS[ramo] : GERAL;
  const t = (s: string) => falar(v, s);
  const acai = ramo === "acaiteria";
  const exemplo = EXEMPLOS[ramo ?? "acaiteria"];
  const pronto = info ? `o cardápio padrão de ${info.loja}` : "um cardápio de açaí, hambúrguer, marmita ou pizza";
  const bonusCasal = acai
    ? "O guia de boas práticas do iFood e os bastidores da operação do Casal do Açaí — da montagem do copo ao pico de 850 pedidos."
    : "O guia de boas práticas do iFood serve para qualquer loja. Os quatro e-books contam os bastidores do Casal do Açaí: bancada, compra e divulgação, com exemplos de açaí.";

  return {
    tituloAba: info ? `Calculadora de CMV para ${info.loja} · Locus` : "Calculadora de CMV e preço para delivery · Locus",
    descricao: acai
      ? "Descubra quanto custa cada copo de açaí e por quanto vender no iFood. Com bônus: guia de boas práticas do iFood e e-books do Casal do Açaí."
      : info
        ? t("Descubra quanto custa cada {copo} e por quanto vender no iFood, na 99Food e no balcão. Sem planilha, com cardápio pronto para começar.")
        : "Descubra quanto custa cada item do seu cardápio e por quanto vender no iFood, na 99Food e no balcão. Para açaí, hambúrguer, marmita e pizza.",
    publico: info?.publico ?? "Para quem vende açaí, hambúrguer, marmita ou pizza no delivery",
    manchete: info
      ? t("Descubra o preço certo de cada {copo} — e pare de vender no prejuízo.")
      : "Descubra o preço certo de cada item do cardápio — e pare de vender no prejuízo.",
    apoio: `Sem planilha e sem entender de CMV. A calculadora soma ingredientes, ${
      acai ? "adicionais grátis" : "embalagem"
    }, a taxa do app e os seus gastos fixos, e entrega o número para digitar no cardápio.`,
    problema: `Três custos que quase ninguém põe no preço${info ? ` ${v.doSeu}` : ""}.`,
    cardapioPronto: `Um botão monta ${pronto} e você só troca os preços.`,
    passoMontagem: {
      titulo: t("O que vai em cada {copo}"),
      texto: acai ? "O que sempre vai e os adicionais grátis que o cliente escolhe." : "Quanto vai de cada ingrediente e da embalagem.",
    },
    passoLoja: t("Taxa do iFood, gastos do mês e {quantos|quantas} {copos} você vende."),
    antes: [
      "Preço copiado do concorrente ou no chute",
      acai ? "Adicional grátis que ninguém contou" : "Embalagem que ninguém contou",
      "Taxa do iFood descoberta no repasse",
      "Promoção que dá prejuízo sem você saber",
    ],
    depois: [
      t("Preço calculado {copo} a {copo}, terminado em ,90"),
      acai ? "Os adicionais mais caros já dentro da conta" : "Ingredientes, embalagem e folga já dentro da conta",
      "Taxa e gastos fixos descontados antes",
      "Simulador mostra até onde dá para dar desconto",
    ],
    perguntas: [
      {
        p: "Preciso entender de CMV ou de planilha?",
        r: t("Não. Você informa o que compra e como monta {o|a} {copo}; a conta é da calculadora. O resultado é uma frase: o preço para digitar no iFood."),
      },
      {
        p: "E se eu não souber o preço de tudo?",
        r: `Comece com ${pronto}, já com ingredientes e receitas de exemplo, e troque os preços aos poucos. O que ainda for de exemplo fica marcado.`,
      },
      {
        p: "Vendo outra coisa. Serve para mim?",
        r: "Serve. Açaí, hambúrguer, marmita e pizza já têm um cardápio pronto para começar. Se você vende outra comida, cadastra os seus itens do zero, e a conta é a mesma.",
      },
      {
        p: "Serve para 99Food, Keeta e entrega própria?",
        r: "Sim. Você escolhe o app (iFood, 99Food ou Keeta) e o plano — entrega pelo app ou motoboy próprio — e a taxa vem preenchida. Se o seu contrato for diferente, é só digitar a sua.",
      },
    ],
    bonusApoio: bonusCasal,
    bonusLinha: acai ? "Guia do iFood + 4 e-books do Casal do Açaí" : "Guia do iFood + 4 e-books do Casal do Açaí (exemplos de açaí)",
    final: info ? t("{Seu próximo|Sua próxima} {copo} pode sair com o preço certo.") : "Seu próximo pedido pode sair com o preço certo.",
    cadastro: ramo ? `/cadastro?vende=${ramo}` : "/cadastro",
    exemplo,
    vocab: VOCABULARIOS[ramo ?? "acaiteria"],
  };
}

/** A mensalidade comparada com o próprio produto: "menos que 1 marmita M por mês". */
export function ancoraDoPreco(mensalidade: number, e: ExemploVenda, v: Vocabulario): string {
  const n = mensalidade / e.r.precoSugerido;
  if (Math.abs(mensalidade - e.r.precoSugerido) < 0.005) return `o preço de 1 ${e.nome} por mês`;
  return n < 1 ? `menos que 1 ${e.nome} por mês` : `menos que ${Math.ceil(n + 1e-9)} ${v.copos} de ${brl(e.r.precoSugerido)} por mês`;
}
