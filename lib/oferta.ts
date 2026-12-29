import { brl } from "./format";

/**
 * As frases da oferta, num lugar só. A página de venda, o cadastro, o
 * formulário do cartão e "Minha assinatura" dizem a MESMA coisa sobre
 * renovação automática e cancelamento — sem letra miúda em nenhum deles.
 */

export function mensal(valor: number | null): string {
  return valor !== null ? `${brl(valor)}/mês` : "a mensalidade";
}

/** "7 dias grátis" */
export function diasGratis(dias: number): string {
  return `${dias} ${dias === 1 ? "dia grátis" : "dias grátis"}`;
}

/** Linha curta para botão e topo: "7 dias grátis · depois R$ 19,90/mês". */
export function resumoOferta(dias: number, valor: number | null): string {
  return dias > 0 ? `${diasGratis(dias)} · depois ${mensal(valor)}` : mensal(valor);
}

/** A regra inteira, em uma frase. */
export function regraRenovacao(dias: number, valor: number | null): string {
  const depois =
    dias > 0
      ? `Depois dos ${diasGratis(dias)}, a assinatura renova automaticamente por ${mensal(valor)} no cartão cadastrado`
      : `A assinatura renova automaticamente por ${mensal(valor)} no cartão cadastrado`;
  return `${depois}. Cancele a qualquer momento, sem multa e sem fidelidade.`;
}

/**
 * O que o lojista precisa saber antes de digitar o cartão.
 * `teste` = os dias são do teste grátis; senão, são os que ele já tem.
 */
export function avisoAntesDoCartao(
  dias: number,
  valor: number | null,
  primeiraCobranca: string | null,
  teste = true
): string[] {
  if (dias > 0 && !teste) {
    return [
      "Hoje você não paga nada: seu acesso atual continua valendo até o fim.",
      `Quando ele acabar${primeiraCobranca ? `, em ${primeiraCobranca}` : ""}, cobramos a mensalidade de ${mensal(valor)} neste cartão.`,
      "Depois disso, a renovação é automática todo mês, no mesmo cartão.",
      `Cancele a qualquer momento em "Minha assinatura". Cancelando antes dessa data, nada é cobrado.`,
    ];
  }
  if (dias > 0) {
    return [
      `Hoje você não paga nada: são ${diasGratis(dias)} com a calculadora completa.`,
      `${primeiraCobranca ? `Em ${primeiraCobranca}` : `No ${dias + 1}º dia`}, cobramos a 1ª mensalidade de ${mensal(valor)} neste cartão.`,
      "Depois disso, a renovação é automática todo mês, no mesmo cartão.",
      `Cancele a qualquer momento em "Minha assinatura". Cancelando durante o teste, nada é cobrado.`,
    ];
  }
  return [
    `A 1ª mensalidade de ${mensal(valor)} é cobrada agora neste cartão.`,
    "Depois, a renovação é automática todo mês, no mesmo cartão.",
    `Cancele a qualquer momento em "Minha assinatura": você usa até o fim do mês já pago e nada mais é cobrado.`,
  ];
}
