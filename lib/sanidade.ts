/**
 * Conferência do cadastro (Etapa 2B). Regras puras, sem tela e sem banco.
 *
 * Três níveis:
 *  - "bloqueia": não dá para salvar (vazio, zero, negativo, conversão sem peso).
 *  - "pergunta": salva, mas pergunta "está certo?" (custo fora da faixa,
 *    texto da compra que contradiz a quantidade, 0,04 g de banana...).
 *  - "informa": só um selo (peso estimado).
 *
 * As faixas de custo são SÓ para alerta de conferência: nunca bloqueiam um
 * valor. Cada faixa diz a unidade (R$/kg, R$/L ou R$/unidade) e só vale para
 * ingrediente na mesma unidade. Categoria não reconhecida não tem faixa.
 *
 * Confirmação: cada alerta tem uma `chave` montada com o código do alerta e
 * os valores que importam (preço, quantidade, rendimento, unidade). "Está
 * certo" grava a chave; ela só deixa de bater — e o alerta volta — quando um
 * desses valores muda. Bloqueio nunca é confirmável.
 *
 * Nada aqui muda cálculo nem cadastro existente.
 */

import { brl } from "./format";
import { lerNumeroBR, textoNumero } from "./numero";
import {
  categoriaPeloNome,
  normalizarNome,
  type Categoria,
  type Nicho,
} from "./categorias";
import {
  comoUnidade,
  converter,
  custoPorBase,
  dimensao,
  ehUnidadeCompra,
  naMenorUnidade,
  type Base,
  type UnidadeCompra,
  type UnidadeMedida,
} from "./unidades";
import { falar, vocabulario } from "./vocabulario";

/* ------------------------------------------------------------------ */
/* Faixas                                                              */
/* ------------------------------------------------------------------ */

export interface FaixaInsumo {
  categoria: Categoria;
  /** Só para ingrediente com este nome (ex.: "banana"). Ausente = a categoria toda. */
  item?: string;
  /** Unidade da faixa: R$ por kg, por L ou por unidade. */
  por: Base;
  min: number;
  max: number;
}

/**
 * Proposta inicial (aprovada), ajustada nos dados da base. A Locus troca em
 * /admin (config_app.faixas_insumo) sem publicar versão nova.
 * Cobertura, gelado, creme e leite condensado têm faixa em kg e em L: vale a
 * unidade que o lojista escolheu. As de litro começam com os limites do kg.
 */
export const FAIXAS_INSUMO_PADRAO: FaixaInsumo[] = [
  { categoria: "embalagem", por: "un", min: 0.002, max: 5 },
  { categoria: "fruta", item: "banana", por: "kg", min: 3, max: 16 },
  { categoria: "fruta", item: "morango", por: "kg", min: 10, max: 60 },
  { categoria: "fruta", por: "kg", min: 2, max: 60 },
  { categoria: "gelado", por: "kg", min: 5, max: 30 },
  { categoria: "gelado", por: "L", min: 5, max: 30 },
  { categoria: "po", por: "kg", min: 12, max: 80 },
  { categoria: "leite_condensado", por: "kg", min: 7, max: 30 },
  { categoria: "leite_condensado", por: "L", min: 7, max: 30 },
  { categoria: "creme", por: "kg", min: 10, max: 110 },
  { categoria: "creme", por: "L", min: 10, max: 110 },
  { categoria: "cobertura", por: "kg", min: 8, max: 70 },
  { categoria: "cobertura", por: "L", min: 8, max: 70 },
  { categoria: "seco", por: "kg", min: 8, max: 80 },
  { categoria: "queijo", por: "kg", min: 20, max: 90 },
  { categoria: "liquido", por: "L", min: 2, max: 40 },
  // Etapa 5: só para os outros tipos de loja. Também só perguntam, não travam.
  { categoria: "carne", por: "kg", min: 10, max: 150 },
  { categoria: "pao", por: "un", min: 0.2, max: 8 },
  { categoria: "pao", por: "kg", min: 3, max: 50 },
  { categoria: "verdura", por: "kg", min: 1.5, max: 60 },
  { categoria: "grao", por: "kg", min: 1, max: 40 },
  { categoria: "molho", por: "kg", min: 5, max: 90 },
  { categoria: "molho", por: "L", min: 5, max: 90 },
];

const CATEGORIAS: Categoria[] = [
  "embalagem", "fruta", "gelado", "po", "leite_condensado",
  "creme", "cobertura", "seco", "queijo", "liquido",
  "carne", "pao", "verdura", "grao", "molho",
];

const TEXTO_POR: Record<Base, string> = { kg: "o quilo", L: "o litro", un: "a unidade" };

/** "R$/kg", "R$/L", "R$/unidade". */
export function unidadeDaFaixa(por: Base): string {
  return por === "un" ? "R$/unidade" : `R$/${por}`;
}

/**
 * Valida o que veio de config_app.faixas_insumo. Linha inválida é
 * descartada; lista vazia ou ausente cai no padrão. Nunca quebra a tela.
 *
 * Linha do padrão que não está na lista salva entra com o valor do padrão:
 * sem isso, quem salvou as faixas antes de uma linha nova existir ficaria
 * sem ela, e o painel mostraria um limite que não estava valendo.
 */
export function mesclarFaixas(valor: unknown): FaixaInsumo[] {
  if (!Array.isArray(valor)) return FAIXAS_INSUMO_PADRAO;
  const boas: FaixaInsumo[] = [];
  for (const v of valor) {
    if (!v || typeof v !== "object") continue;
    const f = v as Record<string, unknown>;
    const categoria = f.categoria as Categoria;
    const por = f.por as Base;
    const min = Number(f.min);
    const max = Number(f.max);
    if (!CATEGORIAS.includes(categoria)) continue;
    if (por !== "kg" && por !== "L" && por !== "un") continue;
    if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || max <= min) continue;
    const item = typeof f.item === "string" && f.item.trim() ? normalizarNome(f.item) : undefined;
    boas.push({ categoria, por, min, max, ...(item ? { item } : {}) });
  }
  if (boas.length === 0) return FAIXAS_INSUMO_PADRAO;
  const mesma = (a: FaixaInsumo, b: FaixaInsumo) =>
    a.categoria === b.categoria && a.por === b.por && (a.item ?? "") === (b.item ?? "");
  return [...boas, ...FAIXAS_INSUMO_PADRAO.filter((p) => !boas.some((b) => mesma(b, p)))];
}

/** Faixa que vale para o ingrediente: a do item pelo nome, senão a da categoria. */
export function faixaPara(
  nome: string,
  categoria: Categoria | null,
  por: Base,
  faixas: FaixaInsumo[] = FAIXAS_INSUMO_PADRAO
): FaixaInsumo | null {
  if (!categoria) return null;
  const n = normalizarNome(nome);
  const daCategoria = faixas.filter((f) => f.categoria === categoria && f.por === por);
  const doItem = daCategoria.find(
    (f) => f.item && new RegExp(`(^|[^a-z0-9])${f.item.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(n)
  );
  return doItem ?? daCategoria.find((f) => !f.item) ?? null;
}

/* ------------------------------------------------------------------ */
/* Alertas e confirmação                                               */
/* ------------------------------------------------------------------ */

export type Nivel = "bloqueia" | "pergunta" | "informa";

export type CodigoAlerta =
  | "preco_invalido"
  | "quantidade_invalida"
  | "precisa_peso"
  | "precisa_unidades"
  | "precisa_volume"
  | "conversao_impossivel"
  | "rendeu_mais"
  | "custo_fora_da_faixa"
  | "compra_contradiz"
  | "peso_estimado"
  | "item_invalido"
  | "item_quase_zero"
  | "soma_fora_do_tamanho"
  | "sem_base_gelada"
  | "sem_principal";

export interface Alerta {
  codigo: CodigoAlerta;
  nivel: Nivel;
  mensagem: string;
  /** Identifica o alerta E os valores em que ele foi visto. */
  chave: string;
  /** Campo que a tela deve destacar ou abrir. */
  campo?: "preco" | "quantidade" | "peso" | "unidades" | "volume" | "unidade" | "item" | "produto";
  /** Valor provável (ex.: 40 no lugar de 0,04), na unidade do item. */
  sugestao?: number;
}

/** Número em forma estável para a chave (0.90 e 0.9 dão o mesmo). */
function n(v: number | null | undefined): string {
  return typeof v === "number" && Number.isFinite(v) ? String(Number(v.toPrecision(12))) : "-";
}

/** Alertas que ainda precisam de resposta (bloqueio sempre conta). */
export function alertasPendentes(alertas: Alerta[], confirmados: readonly string[]): Alerta[] {
  const ok = new Set(confirmados);
  return alertas.filter((a) => a.nivel === "bloqueia" || (a.nivel === "pergunta" && !ok.has(a.chave)));
}

/**
 * Grava o "está certo" de um alerta. Devolve a lista nova (sem repetir).
 * Bloqueio e informação não se confirmam.
 */
export function confirmarAlerta(confirmados: readonly string[], alerta: Alerta): string[] {
  if (alerta.nivel !== "pergunta" || confirmados.includes(alerta.chave)) return [...confirmados];
  return [...confirmados, alerta.chave];
}

export function podeSalvar(alertas: Alerta[]): boolean {
  return !alertas.some((a) => a.nivel === "bloqueia");
}

/* ------------------------------------------------------------------ */
/* Ingrediente                                                         */
/* ------------------------------------------------------------------ */

export interface CadastroInsumo {
  nome: string;
  /** undefined = pelo nome; null = o lojista disse que não se encaixa. */
  categoria?: Categoria | null;
  preco: number | null;
  /** O que veio da loja: 12 un, 1 caixa, 10 L, 1 kg... */
  compra: { quantidade: number | null; unidade: UnidadeCompra };
  /** Unidade em que o ingrediente é usado e o custo é calculado. */
  unidadeUso: UnidadeMedida;
  /**
   * Total que dá para usar da compra INTEIRA: quanto rendeu ou pesou, já sem
   * casca, ou quantas unidades vieram (1 pacote com 50 copos = 50 un).
   * Obrigatório quando a compra não vira a unidade de uso sozinha.
   */
  rendimento?: { quantidade: number | null; unidade: UnidadeMedida } | null;
  rendimentoOrigem?: "medido" | "estimado" | null;
  /** Texto livre "Como você compra" (cadastros antigos). */
  comoCompra?: string | null;
}

/** Colunas do ingrediente que a conferência lê. */
export interface InsumoSalvo {
  nome: string;
  preco_pago: number | null;
  quantidade_embalagem: number | null;
  unidade_medida: string;
  como_compra?: string | null;
  categoria?: string | null;
  compra_quantidade?: number | null;
  compra_unidade?: string | null;
  rendimento_origem?: string | null;
}

/** null = sugerir pelo nome; "outro" = o lojista disse que não se encaixa. */
export function categoriaSalva(c: string | null | undefined): Categoria | null | undefined {
  if (c === "outro") return null;
  return CATEGORIAS.includes(c as Categoria) ? (c as Categoria) : undefined;
}

/**
 * Ingrediente gravado -> cadastro. Sem `compra_*` (todo cadastro antigo),
 * é comprado e usado na mesma medida. O texto livre "Como você compra" só
 * vale enquanto a compra não foi informada nos campos próprios.
 */
export function deInsumoSalvo(i: InsumoSalvo): CadastroInsumo {
  const uso = comoUnidade(i.unidade_medida);
  const qtd = i.quantidade_embalagem;
  const base = { nome: i.nome, categoria: categoriaSalva(i.categoria), preco: i.preco_pago, unidadeUso: uso };
  if (!i.compra_quantidade || !ehUnidadeCompra(i.compra_unidade)) {
    return { ...base, compra: { quantidade: qtd, unidade: uso }, comoCompra: i.como_compra ?? null };
  }
  const origem = i.rendimento_origem === "medido" || i.rendimento_origem === "estimado" ? i.rendimento_origem : null;
  return {
    ...base,
    compra: { quantidade: i.compra_quantidade, unidade: i.compra_unidade },
    rendimento: origem ? { quantidade: qtd, unidade: uso } : null,
    rendimentoOrigem: origem,
  };
}

/** Assinatura dos valores que, se mudarem, fazem a pergunta voltar. */
function impressaoInsumo(c: CadastroInsumo): string {
  const r = c.rendimento;
  return [
    n(c.preco),
    n(c.compra.quantidade), c.compra.unidade,
    c.unidadeUso,
    // Na menor unidade: 900 g digitado e 0,9 kg gravado são o mesmo rendimento.
    r ? `${n(r.quantidade === null ? null : naMenorUnidade(r.quantidade, r.unidade))}${dimensao(r.unidade)}` : "-",
  ].join("|");
}

/** Quantidade aproveitável, na unidade de uso. */
export function quantidadeAproveitavel(c: CadastroInsumo) {
  if (c.rendimento) {
    return converter(c.rendimento.quantidade, c.rendimento.unidade, c.unidadeUso);
  }
  return converter(c.compra.quantidade, c.compra.unidade, c.unidadeUso);
}

const UNIDADE_NO_TEXTO: Record<string, UnidadeCompra> = {
  kg: "kg", kilo: "kg", kilos: "kg", quilo: "kg", quilos: "kg",
  g: "g", gr: "g", grama: "g", gramas: "g",
  l: "L", lt: "L", litro: "L", litros: "L",
  ml: "ml",
  un: "un", und: "un", unid: "un", unidade: "un", unidades: "un",
};

/** Lê "caixa 10 kg", "fardo 5.000 un", "pote 2,6 kg" -> números possíveis + unidade. */
export function lerMedidaDoTexto(
  texto: string | null | undefined
): { valores: number[]; unidade: UnidadeCompra; original: string } | null {
  if (!texto) return null;
  const m = normalizarNome(texto).match(/(\d[\d.,]*)\s*(kg|kilos?|quilos?|gramas?|gr|g|litros?|lt|l|ml|unidades?|unid|und|un)\b/);
  if (!m) return null;
  const unidade = UNIDADE_NO_TEXTO[m[2]];
  if (!unidade) return null;
  const leitura = lerNumeroBR(m[1]);
  const valores = leitura.ok ? [leitura.valor] : leitura.motivo === "ambiguo" ? [...leitura.opcoes] : [];
  if (valores.length === 0) return null;
  return { valores, unidade, original: `${m[1]} ${m[2]}` };
}

function proximo(a: number, b: number): boolean {
  return Math.abs(a - b) <= Math.max(a, b) * 0.02;
}

export interface OpcoesConferencia {
  faixas?: FaixaInsumo[];
  nicho?: Nicho;
}

/** Confere um ingrediente. Lista vazia = nada a perguntar. */
export function conferirInsumo(c: CadastroInsumo, opcoes: OpcoesConferencia = {}): Alerta[] {
  const faixas = opcoes.faixas ?? FAIXAS_INSUMO_PADRAO;
  const nicho = opcoes.nicho ?? "acaiteria";
  const imp = impressaoInsumo(c);
  const alertas: Alerta[] = [];
  const add = (a: Omit<Alerta, "chave">) => alertas.push({ ...a, chave: `${a.codigo}|${imp}` });

  if (!(typeof c.preco === "number" && Number.isFinite(c.preco) && c.preco > 0)) {
    add({ codigo: "preco_invalido", nivel: "bloqueia", campo: "preco", mensagem: "Coloque quanto você pagou. Precisa ser maior que zero." });
  }
  const qtd = c.compra.quantidade;
  if (!(typeof qtd === "number" && Number.isFinite(qtd) && qtd > 0)) {
    add({ codigo: "quantidade_invalida", nivel: "bloqueia", campo: "quantidade", mensagem: "Coloque quanto veio na compra. Precisa ser maior que zero." });
  }
  if (c.rendimento && !(typeof c.rendimento.quantidade === "number" && c.rendimento.quantidade > 0)) {
    add({ codigo: "quantidade_invalida", nivel: "bloqueia", campo: "peso", mensagem: "Coloque quanto rendeu. Precisa ser maior que zero." });
  }
  if (alertas.length > 0) return alertas;

  const aproveitavel = quantidadeAproveitavel(c);
  if (!aproveitavel.ok) {
    const { motivo, mensagem } = aproveitavel;
    if (motivo === "precisa_peso") add({ codigo: motivo, nivel: "bloqueia", campo: "peso", mensagem });
    else if (motivo === "precisa_unidades") add({ codigo: motivo, nivel: "bloqueia", campo: "unidades", mensagem });
    else if (motivo === "precisa_volume") add({ codigo: motivo, nivel: "bloqueia", campo: "volume", mensagem });
    else add({ codigo: "conversao_impossivel", nivel: "bloqueia", campo: "unidade", mensagem });
    return alertas;
  }

  const categoria = c.categoria === undefined ? categoriaPeloNome(c.nome, nicho) : c.categoria;

  // Rendeu mais do que comprou (só quando as duas são da mesma medida).
  if (c.rendimento) {
    const dCompra = dimensao(c.compra.unidade);
    if (dCompra === dimensao(c.rendimento.unidade) && (dCompra === "massa" || dCompra === "volume")) {
      const comprado = naMenorUnidade(qtd as number, c.compra.unidade as UnidadeMedida);
      const rendeu = naMenorUnidade(c.rendimento.quantidade as number, c.rendimento.unidade);
      // Arroz, feijão e macarrão crescem na panela: até 4 vezes é o normal.
      if (rendeu > comprado * (categoria === "grao" ? 4 : 1.0001)) {
        add({
          codigo: "rendeu_mais",
          nivel: "pergunta",
          campo: "peso",
          mensagem: "Rendeu mais do que você comprou. Arroz e massa crescem no preparo; fruta não. Está certo?",
        });
      }
    }
  }

  // Custo fora da faixa da categoria (só alerta).
  const custo = custoPorBase(c.preco, aproveitavel.valor, c.unidadeUso);
  if (custo) {
    const faixa = faixaPara(c.nome, categoria, custo.por, faixas);
    if (faixa && (custo.valor < faixa.min || custo.valor > faixa.max)) {
      const alto = custo.valor > faixa.max;
      add({
        codigo: "custo_fora_da_faixa",
        nivel: "pergunta",
        campo: "preco",
        mensagem:
          `${brl(custo.valor)} ${TEXTO_POR[custo.por]} de ${c.nome.trim()} parece ${alto ? "alto" : "baixo"}. ` +
          `O comum fica entre ${brl(faixa.min)} e ${brl(faixa.max)} ${TEXTO_POR[custo.por]}. Está certo?`,
      });
    }
  }

  // "Como você compra" diz uma coisa e a quantidade diz outra.
  const medida = lerMedidaDoTexto(c.comoCompra);
  if (medida && dimensao(medida.unidade) === dimensao(c.compra.unidade)) {
    const bate = medida.valores.some((v) => {
      const conv = converter(v, medida.unidade, c.compra.unidade);
      return conv.ok && proximo(conv.valor, qtd as number);
    });
    if (!bate) {
      add({
        codigo: "compra_contradiz",
        nivel: "pergunta",
        campo: "quantidade",
        mensagem: `Em “Como você compra” está ${medida.original}, mas a quantidade é ${textoNumero(qtd as number)} ${c.compra.unidade}. Qual está certo?`,
      });
    }
  }

  if (c.rendimento && c.rendimentoOrigem === "estimado") {
    add({ codigo: "peso_estimado", nivel: "informa", campo: "peso", mensagem: "Peso estimado. Quando puder, pese e troque." });
  }

  return alertas;
}

/* ------------------------------------------------------------------ */
/* Item do produto e produto                                           */
/* ------------------------------------------------------------------ */

export interface ItemParaConferir {
  nomeInsumo: string;
  categoria?: Categoria | null;
  /** Unidade do ingrediente (é nela que a quantidade é gravada). */
  unidadeInsumo: UnidadeMedida;
  quantidade: number | null;
  tipo?: "base" | "adicional_gratis";
}

function categoriaDoItem(i: ItemParaConferir, nicho: Nicho): Categoria | null {
  return i.categoria === undefined ? categoriaPeloNome(i.nomeInsumo, nicho) : i.categoria;
}

export interface OpcoesItem {
  nicho?: Nicho;
  /** Tamanho do copo em ml. Sem ele, não dá para saber se a sugestão cabe. */
  tamanhoMl?: number | null;
}

/**
 * Confere um item do produto: "0,04 g de banana. Você quis dizer 40 g?"
 * Só sugere o ×1000 quando o resultado cabe no copo (até metade do tamanho).
 * Senão — 0,51 g viraria 510 g num copo de 400 ml — só pergunta quanto vai.
 */
export function conferirItem(i: ItemParaConferir, opcoes: OpcoesItem = {}): Alerta[] {
  const nicho = opcoes.nicho ?? "acaiteria";
  const chave = (codigo: CodigoAlerta) => `${codigo}|${n(i.quantidade)}|${i.unidadeInsumo}`;
  if (!(typeof i.quantidade === "number" && Number.isFinite(i.quantidade) && i.quantidade > 0)) {
    return [{ codigo: "item_invalido", nivel: "bloqueia", campo: "item", chave: chave("item_invalido"), mensagem: "Coloque quanto vai deste ingrediente. Precisa ser maior que zero." }];
  }
  const d = dimensao(i.unidadeInsumo);
  if (d !== "massa" && d !== "volume") return [];
  if (categoriaDoItem(i, nicho) === "embalagem") return [];

  const pequena = naMenorUnidade(i.quantidade, i.unidadeInsumo); // g ou ml
  if (pequena >= 1) return [];
  const sigla = d === "massa" ? "g" : "ml";
  const alerta: Alerta = {
    codigo: "item_quase_zero",
    nivel: "pergunta",
    campo: "item",
    chave: chave("item_quase_zero"),
    mensagem: `${textoNumero(pequena)} ${sigla} de ${i.nomeInsumo.trim().toLowerCase()}. `,
  };
  const provavel = pequena * 1000;
  if (opcoes.tamanhoMl && provavel <= opcoes.tamanhoMl / 2) {
    alerta.sugestao = i.quantidade * 1000;
    alerta.mensagem += `Você quis dizer ${textoNumero(provavel)} ${sigla}?`;
  } else {
    alerta.mensagem += `${d === "massa" ? "Quantos gramas" : "Quantos ml"} vão ${falar(vocabulario(nicho), "nest{e|a} {copo}")}?`;
  }
  return [alerta];
}

/** O que não pode faltar, por tipo de loja. Só pergunta: pode ser vegetariano ou doce. */
const PRINCIPAL: Partial<Record<Nicho, { categoria: Categoria; mensagem: string }>> = {
  hamburgueria: { categoria: "carne", mensagem: "Este lanche não tem carne. Está certo?" },
  marmitaria: { categoria: "carne", mensagem: "Esta marmita não tem carne. Está certo?" },
  pizzaria: { categoria: "queijo", mensagem: "Esta pizza não tem queijo. Está certo?" },
};

export interface ProdutoParaConferir {
  /** Tamanho do copo em ml (null = não informado). */
  tamanhoMl: number | null;
  itens: ItemParaConferir[];
}

/**
 * Confere o produto:
 *  - soma em g + ml do que SEMPRE vai (base) fora de 0,4 a 1,3 vez o tamanho;
 *  - açaiteria sem açaí, cupuaçu ou sorvete.
 * Adicionais grátis ficam fora da soma: o cliente escolhe só alguns.
 */
export function conferirProduto(p: ProdutoParaConferir, nicho: Nicho = "acaiteria"): Alerta[] {
  const alertas: Alerta[] = [];
  const base = p.itens.filter((i) => (i.tipo ?? "base") === "base");
  const soma = base.reduce((s, i) => {
    const d = dimensao(i.unidadeInsumo);
    if ((d !== "massa" && d !== "volume") || !(typeof i.quantidade === "number" && i.quantidade > 0)) return s;
    return s + naMenorUnidade(i.quantidade, i.unidadeInsumo);
  }, 0);

  if (p.tamanhoMl && p.tamanhoMl > 0 && soma > 0) {
    const razao = soma / p.tamanhoMl;
    if (razao < 0.4 || razao > 1.3) {
      alertas.push({
        codigo: "soma_fora_do_tamanho",
        nivel: "pergunta",
        campo: "produto",
        chave: `soma_fora_do_tamanho|${n(p.tamanhoMl)}|${n(soma)}`,
        mensagem:
          `O que sempre vai soma ${textoNumero(Math.round(soma))} g/ml num copo de ${textoNumero(p.tamanhoMl)} ml. ` +
          (razao < 0.4 ? "Parece pouco." : "Parece muito.") + " Está certo?",
      });
    }
  }

  if (nicho === "acaiteria" && p.itens.length > 0) {
    const temGelado = p.itens.some((i) => categoriaDoItem(i, nicho) === "gelado");
    if (!temGelado) {
      alertas.push({
        codigo: "sem_base_gelada",
        nivel: "pergunta",
        campo: "produto",
        chave: "sem_base_gelada",
        mensagem: "Este copo não tem açaí, cupuaçu nem sorvete. Está certo?",
      });
    }
  }
  const principal = PRINCIPAL[nicho];
  if (principal && p.itens.length > 0 && !p.itens.some((i) => categoriaDoItem(i, nicho) === principal.categoria)) {
    alertas.push({
      codigo: "sem_principal",
      nivel: "pergunta",
      campo: "produto",
      chave: "sem_principal",
      mensagem: principal.mensagem,
    });
  }
  return alertas;
}
