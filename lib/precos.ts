import { brl, num } from "./format";
import type { ResultadoCopo } from "./calculo";

/**
 * Os dois formatos em que o lojista leva os preços embora: o texto para
 * colar no WhatsApp e a planilha para abrir no computador.
 *
 * Fica em lib, e não no componente, pela mesma razão que o cálculo fica:
 * é contrato de saída, não desenho de tela. Assim dá para travar o
 * formato em teste sem subir React nenhum.
 */

/** "Açaí do Biel" -> "precos-acai-do-biel.csv". */
export function nomeDoArquivo(nomeLoja: string): string {
  return `precos-${slug(nomeLoja)}.csv`;
}

function slug(nome: string): string {
  return (
    nome
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "minha-loja"
  );
}

/** Número para planilha brasileira: ponto decimal vira vírgula. */
function csvNum(n: number, casas = 2): string {
  return n.toFixed(casas).replace(".", ",");
}

export function textoDaLista(
  resultados: ResultadoCopo[],
  nomeLoja: string,
  metaLucro: number,
  taxa: number,
  nomeApp = "iFood"
): string {
  const linhas = resultados.map((r) => `${r.nome}: ${brl(r.precoSugerido)}`);
  return [
    `Preços para o ${nomeApp} — ${nomeLoja}`,
    ...linhas,
    `(lucro de ${brl(metaLucro)} por copo já descontada a taxa de ${num(taxa, 1)} %)`,
  ].join("\n");
}

export function csvDosPrecos(resultados: ResultadoCopo[]): string {
  const cabecalho = [
    "copo",
    "custo_ingredientes",
    "folga",
    "custo_copo",
    "fixo_por_copo",
    "custo_total",
    "taxa_pct",
    "meta_lucro",
    "preco_sugerido",
    "sobra",
    "cmv_pct",
    "piso",
  ].join(";");

  const linhas = resultados.map((r) =>
    [
      r.nome.replace(/;/g, ","),
      csvNum(r.custoIngredientes),
      csvNum(r.folga),
      csvNum(r.custoCopo),
      csvNum(r.fixoPorCopo),
      csvNum(r.custoTotal),
      csvNum(r.taxa, 1),
      csvNum(r.metaLucro),
      csvNum(r.precoSugerido),
      csvNum(r.sobra),
      csvNum(r.cmvPct, 1),
      csvNum(r.piso),
    ].join(";")
  );

  return [cabecalho, ...linhas].join("\r\n");
}
