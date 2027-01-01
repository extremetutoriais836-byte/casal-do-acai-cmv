import { noCanal, tituloCanal, type CanalId } from "./canais";
import { brl, num } from "./format";
import { textoNumero } from "./numero";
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

/** Os preços de todos os copos num lugar de venda. O primeiro é o principal. */
export interface PrecosDoCanal {
  id: CanalId;
  resultados: ResultadoCopo[];
}

/** "com 20 % de desconto, R$ 20,72; ", ou nada. */
function comDesconto(r: ResultadoCopo): string {
  return r.descontoPct > 0 ? `com ${textoNumero(r.descontoPct)} % de desconto, ${brl(r.precoSugerido)}; ` : "";
}

export function textoDaLista(canais: PrecosDoCanal[], nomeLoja: string, copo = "copo"): string {
  // A sobra REAL de cada copo: o preço sobe até terminar em ,90, então sobra
  // um pouco mais do que o lucro pedido.
  const linhas = (c: PrecosDoCanal) =>
    c.resultados.map((r) => `${r.nome}: ${brl(r.precoTabela)} (${comDesconto(r)}sobram ${brl(r.sobra)})`);
  if (canais.length !== 1) {
    return [
      `Preços — ${nomeLoja}`,
      ...canais.flatMap((c) => ["", tituloCanal(c.id), ...linhas(c)]),
      "",
      `O que sobra já está sem a taxa de cada lugar e sem o custo de cada ${copo}.`,
    ].join("\n");
  }
  const [c] = canais;
  const taxa = c.resultados[0]?.taxa ?? 0;
  return [
    `Preços para ${noCanal(c.id).slice(1)} — ${nomeLoja}`,
    ...linhas(c),
    `O que sobra já está ${taxa > 0 ? `sem a taxa de ${num(taxa, 1)} % e ` : ""}sem o custo de cada ${copo}.`,
  ].join("\n");
}

/** "Copiar lista": uma coluna por lugar, para colar em planilha ou nas notas. */
export function textoEmColunas(canais: PrecosDoCanal[]): string {
  const linhas = (canais[0]?.resultados ?? []).map((r, k) =>
    [r.nome, ...canais.map((c) => brl(c.resultados[k].precoTabela))].join("\t")
  );
  return [["Item", ...canais.map((c) => tituloCanal(c.id))].join("\t"), ...linhas].join("\n");
}

/** Abre o WhatsApp com a lista pronta; a pessoa escolhe para quem mandar. */
export function linkWhatsApp(texto: string): string {
  return `https://wa.me/?text=${encodeURIComponent(texto.replace(/\u00a0/g, " "))}`;
}

/**
 * Uma linha por copo, com a conta do lugar principal. Vendendo em mais de um
 * (ou com entrega ou promoção), cada lugar ganha as suas colunas no fim.
 */
export function csvDosPrecos(canais: PrecosDoCanal[], copo = "copo"): string {
  const resultados = canais[0]?.resultados ?? [];
  const varios = canais.length > 1 || resultados.some((r) => r.entrega > 0 || r.descontoPct > 0) ? canais : [];
  const promocao = canais.some((c) => c.resultados.some((r) => r.descontoPct > 0));
  const cabecalho = [
    copo,
    "custo_ingredientes",
    "folga",
    `custo_${copo}`,
    `fixo_por_${copo}`,
    "custo_total",
    "taxa_pct",
    "meta_lucro",
    "preco_sugerido",
    "sobra",
    "cmv_pct",
    "piso",
    ...varios.flatMap(({ id }) => [`taxa_${id}`, `entrega_${id}`, `preco_${id}`, `sobra_${id}`, ...(promocao ? [`desconto_${id}`, `preco_com_desconto_${id}`] : [])]),
  ].join(";");

  const linhas = resultados.map((r, k) =>
    [
      r.nome.replace(/;/g, ","),
      csvNum(r.custoIngredientes),
      csvNum(r.folga),
      csvNum(r.custoCopo),
      csvNum(r.fixoPorCopo),
      csvNum(r.custoTotal),
      csvNum(r.taxa, 1),
      csvNum(r.metaLucro),
      csvNum(r.precoTabela),
      csvNum(r.sobra),
      csvNum(r.cmvPct, 1),
      csvNum(r.piso),
      ...varios.flatMap(({ resultados: x }) => [
        csvNum(x[k].taxa, 1),
        csvNum(x[k].entrega),
        csvNum(x[k].precoTabela),
        csvNum(x[k].sobra),
        ...(promocao ? [csvNum(x[k].descontoPct, 1), csvNum(x[k].precoSugerido)] : []),
      ]),
    ].join(";")
  );

  return [cabecalho, ...linhas].join("\r\n");
}
