/**
 * Categoria do ingrediente pelo nome (Etapa 2B).
 *
 * É só SUGESTÃO: serve para já marcar a unidade e escolher a faixa de
 * conferência do custo. O lojista troca quando quiser, e a escolha dele vale.
 *
 * O nome é comparado sem acento e sem caixa, por começo de palavra
 * ("uva" pega "uvas", mas não "luva"). A ORDEM das regras importa:
 * embalagem vem antes de tudo ("Copo de açaí 300 ml" é embalagem), menos pote
 * e saco, que ficam por último ("Granola saco 1 kg" é granola); leite
 * condensado e leite em pó antes de leite, calda/sorvete/creme antes de fruta
 * ("Calda de morango" é cobertura).
 */

export type Categoria =
  | "embalagem"
  | "fruta"
  | "gelado"
  | "po"
  | "leite_condensado"
  | "creme"
  | "cobertura"
  | "seco"
  | "queijo"
  | "liquido"
  | "carne"
  | "pao"
  | "verdura"
  | "grao"
  | "molho";

/** O que a loja vende (`restaurantes.nicho`; vazio = açaiteria). */
export type Nicho = "acaiteria" | "hamburgueria" | "marmitaria" | "pizzaria" | "outro";

/** Regras que só valem fora da açaiteria: lá, nada muda de categoria. */
const FORA_DO_ACAI: Nicho[] = ["hamburgueria", "marmitaria", "pizzaria", "outro"];

export const NOME_CATEGORIA: Record<Categoria, string> = {
  embalagem: "Embalagem e item inteiro",
  fruta: "Fruta",
  gelado: "Gelado",
  po: "Pó",
  leite_condensado: "Leite condensado",
  creme: "Creme",
  cobertura: "Cobertura",
  seco: "Seco",
  queijo: "Queijo",
  liquido: "Líquido",
  carne: "Carne",
  pao: "Pão e massa",
  verdura: "Verdura e legume",
  grao: "Arroz, feijão e macarrão",
  molho: "Molho",
};

/** Os tipos que aparecem na lista do cadastro. O gelado e afins são de açaiteria. */
export function categoriasDoNicho(nicho: Nicho): Categoria[] {
  const todas = Object.keys(NOME_CATEGORIA) as Categoria[];
  const novas: Categoria[] = ["carne", "pao", "verdura", "grao", "molho"];
  if (nicho === "acaiteria") return todas.filter((c) => !novas.includes(c));
  return nicho === "outro" ? todas : ["embalagem", ...novas, "queijo", "seco", "liquido", "fruta", "creme"];
}

/** Sem acento, minúsculo, espaços simples. */
export function normalizarNome(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

interface Regra {
  categoria: Categoria;
  /** Começos de palavra (já sem acento). Pode ter espaço: "leite em po". */
  termos: string[];
  /** Só vale nestes nichos. Ausente = todos. */
  nichos?: Nicho[];
}

const REGRAS: Regra[] = [
  {
    categoria: "embalagem",
    termos: [
      "copo", "tampa", "colher", "sacola", "adesivo", "etiqueta",
      "guardanapo", "canudo", "embalagem", "bandeja descartavel", "lacre",
    ],
  },
  // Marmita é embalagem na açaiteria; nas outras (Etapa 5) é o próprio produto.
  { categoria: "embalagem", termos: ["marmita"], nichos: ["acaiteria"] },
  { categoria: "embalagem", termos: ["marmitex", "talher", "caixa de", "caixa para", "papel", "saquinho"], nichos: FORA_DO_ACAI },
  { categoria: "molho", termos: ["molho", "maionese", "ketchup", "catchup", "mostarda", "barbecue"], nichos: FORA_DO_ACAI },
  { categoria: "pao", termos: ["pao", "paes", "massa"], nichos: FORA_DO_ACAI },
  {
    categoria: "carne",
    termos: [
      "carne", "hamburguer", "blend", "frango", "bacon", "calabresa", "linguica", "presunto",
      "costela", "patinho", "acem", "picanha", "porco", "peixe", "salsicha", "pepperoni",
    ],
    nichos: FORA_DO_ACAI,
  },
  { categoria: "grao", termos: ["arroz", "feijao", "macarrao", "espaguete", "lentilha"], nichos: FORA_DO_ACAI },
  { categoria: "seco", termos: ["oregano", "farofa", "tempero"], nichos: FORA_DO_ACAI },
  { categoria: "queijo", termos: ["requeijao", "cheddar", "catupiry"], nichos: FORA_DO_ACAI },
  {
    categoria: "verdura",
    termos: [
      "alface", "tomate", "cebola", "rucula", "picles", "batata", "cenoura", "repolho",
      "pimentao", "milho", "couve", "beterraba", "pepino", "abobrinha", "salada",
    ],
    nichos: FORA_DO_ACAI,
  },
  { categoria: "leite_condensado", termos: ["leite condensado", "condensado"] },
  {
    categoria: "po",
    termos: ["leite em po", "achocolatado", "farinha lactea", "cacau em po", "em po"],
  },
  {
    categoria: "creme",
    termos: ["creme", "ninho", "nutella", "avela", "recheio", "brigadeiro", "mousse"],
  },
  { categoria: "cobertura", termos: ["calda", "xarope", "cobertura"] },
  { categoria: "gelado", termos: ["acai", "cupuacu", "sorvete"] },
  {
    categoria: "fruta",
    termos: [
      "banana", "morango", "uva", "manga", "kiwi", "abacaxi", "mamao", "maracuja",
      "melancia", "melao", "pessego", "mirtilo", "blueberry", "framboesa",
    ],
  },
  {
    categoria: "seco",
    termos: [
      "granola", "pacoca", "amendoim", "confete", "granulado", "castanha", "aveia",
      "cereal", "sucrilhos", "flocos", "chocoball", "disquete", "jujuba", "gotas",
    ],
  },
  { categoria: "queijo", termos: ["mussarela", "mucarela", "muzzarella", "queijo"] },
  { categoria: "liquido", termos: ["leite", "agua", "suco", "oleo"] },
  // Pote e saco também embrulham comida ("Creme de avelã pote 3 kg"): só são
  // embalagem quando nenhuma regra de comida acima reconheceu o nome.
  { categoria: "embalagem", termos: ["pote", "saco", "saquinho"] },
];

function contemTermo(nome: string, termo: string): boolean {
  // Começo de palavra; o fim pode continuar ("uva" -> "uvas").
  const escapado = termo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escapado}`).test(nome);
}

/** Categoria sugerida pelo nome. null = não reconhecido (o lojista escolhe). */
export function categoriaPeloNome(nome: string, nicho: Nicho = "acaiteria"): Categoria | null {
  const n = normalizarNome(nome);
  if (!n) return null;
  for (const r of REGRAS) {
    if (r.nichos && !r.nichos.includes(nicho)) continue;
    if (r.termos.some((t) => contemTermo(n, t))) return r.categoria;
  }
  return null;
}

/** Unidade em que o custo é pensado e em que a ficha é montada. */
export interface UnidadesSugeridas {
  custo: "kg" | "L" | "un";
  ficha: "g" | "ml" | "un";
}

const SUGESTAO: Record<Categoria, UnidadesSugeridas> = {
  embalagem: { custo: "un", ficha: "un" },
  fruta: { custo: "kg", ficha: "g" },
  gelado: { custo: "kg", ficha: "g" },
  po: { custo: "kg", ficha: "g" },
  leite_condensado: { custo: "kg", ficha: "g" },
  creme: { custo: "kg", ficha: "g" },
  cobertura: { custo: "kg", ficha: "g" },
  seco: { custo: "kg", ficha: "g" },
  queijo: { custo: "kg", ficha: "g" },
  liquido: { custo: "L", ficha: "ml" },
  carne: { custo: "kg", ficha: "g" },
  pao: { custo: "un", ficha: "un" },
  verdura: { custo: "kg", ficha: "g" },
  grao: { custo: "kg", ficha: "g" },
  molho: { custo: "kg", ficha: "g" },
};

/**
 * Unidade que já vem marcada no cadastro. null = não reconhecido: nada vem
 * marcado. Litro também é aceito em gelado, creme e leite condensado
 * (decisão V3); a sugestão continua sendo kg.
 */
export function unidadesSugeridas(categoria: Categoria | null): UnidadesSugeridas | null {
  return categoria ? SUGESTAO[categoria] : null;
}
