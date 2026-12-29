import type { ResultadoCopo } from "./calculo";

/**
 * Lucro desejado acima de 2× o custo do copo: quase sempre é engano (digitou
 * o preço, e não o lucro). O app pergunta em vez de sugerir um preço absurdo.
 * O "sim" fica em `fichas_tecnicas.alertas_confirmados`, com o valor na
 * chave: outro valor pergunta de novo.
 */
export function chaveLucro(metaLucro: number): string {
  return `lucro_alto|${Number(metaLucro.toFixed(2))}`;
}

export function perguntarLucro(r: ResultadoCopo, confirmados: readonly string[] | undefined): boolean {
  return r.lucroAlto && !r.incompleto && !(confirmados ?? []).includes(chaveLucro(r.metaLucro));
}
