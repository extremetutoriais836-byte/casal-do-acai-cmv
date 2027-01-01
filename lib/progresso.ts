/**
 * "4 de 10 itens montados" (Etapa 2F). Módulo puro.
 *
 * O lojista diz quantos itens tem; o app mostra o que falta. Três tipos de
 * linha: ficha (copo que já existe), planejado (tem nome, falta montar) e
 * sem nome (só o número).
 *
 * Nada aqui muda preço: conta sem `itens_cardapio` nem passa por este arquivo.
 */

import { temConteudo, todosOsItens, type FichaRow, type InsumoRow } from "./cardapio";
import { normalizarNome } from "./categorias";
import { precoPorConferirAqui, temBloqueio } from "./conferencia";
import { papelDoInsumo } from "./papel";
import { VOCABULARIOS, type Vocabulario } from "./vocabulario";

export const MAX_ITENS = 300;

export interface ItemPlanejado {
  id: string;
  nome: string;
  ficha_id: string | null;
  descartado: boolean;
}

/* ------------------------------------------------------------------ */
/* Montado ou não                                                      */
/* ------------------------------------------------------------------ */

export type Pendencia =
  | "vazio"
  | "ingrediente_sumiu"
  | "bloqueio"
  | "sem_comida"
  | "sem_embalagem"
  | "item_incompleto"
  | "precos_de_exemplo";

export const TEXTO_PENDENCIA: Record<Pendencia, string> = {
  vazio: "Falta montar",
  ingrediente_sumiu: "Um ingrediente saiu da lista",
  bloqueio: "Ingrediente sem preço ou quantidade",
  sem_comida: "Falta a comida",
  sem_embalagem: "Falta a embalagem",
  item_incompleto: "Falta terminar um item do combo",
  precos_de_exemplo: "Confira os preços de exemplo",
};

/** O que falta para o copo contar como montado. null = montado. */
export function pendenciaDaFicha(
  f: FichaRow,
  insumoPorId: Map<string, InsumoRow>,
  exemplos: Map<string, number>
): Pendencia | null {
  if (!temConteudo(f)) return "vazio";
  const juntos = (f.produtos ?? []).map((p) => (p.ficha && p.quantidade > 0 ? pendenciaDaFicha(p.ficha, insumoPorId, exemplos) : "vazio"));
  // Embalagem o combo pode trazer a dele; o resto tem de estar pronto no item.
  if (juntos.some((p) => p !== null && p !== "sem_embalagem" && p !== "precos_de_exemplo")) return "item_incompleto";
  const usados: InsumoRow[] = [];
  for (const it of f.itens) {
    const ins = insumoPorId.get(it.insumo_id);
    if (!ins) return "ingrediente_sumiu";
    usados.push(ins);
  }
  if (
    f.itens.some((it) => !(Number(it.quantidade_utilizada) > 0)) ||
    usados.some(temBloqueio)
  ) {
    return "bloqueio";
  }
  const papeis = todosOsItens(f).map((it) => papelDoInsumo(insumoPorId.get(it.insumo_id)!));
  if (!papeis.includes("comida")) return "sem_comida";
  if (!papeis.includes("embalagem")) return "sem_embalagem";
  // Copo pronto do cardápio padrão só conta com os preços trocados ou
  // confirmados: o preço que sai dele ainda não é o desta loja.
  if (f.origem_template && usados.some((i) => precoPorConferirAqui(i, insumoPorId, exemplos))) {
    return "precos_de_exemplo";
  }
  return juntos.includes("precos_de_exemplo") ? "precos_de_exemplo" : null;
}

/* ------------------------------------------------------------------ */
/* Nomes e tamanhos                                                    */
/* ------------------------------------------------------------------ */

/** "400 ml" -> 400, "1 litro" -> 1000. Só quando o nome é o tamanho e mais nada. */
export function tamanhoDoNome(nome: string): number | null {
  const m = normalizarNome(nome).match(/^(\d+(?:[.,]\d+)?)\s*(ml|l|litros?)$/);
  if (!m) return null;
  const n = Number(m[1].replace(",", "."));
  return Math.round(m[2] === "ml" ? n : n * 1000) || null;
}

/** Nome e tamanho do copo criado a partir do planejado. */
export function copoDoPlanejado(nome: string, v = VOCABULARIOS.acaiteria): { nome: string; tamanhoMl: number | null } {
  const tamanhoMl = v.temMl ? tamanhoDoNome(nome) : null;
  return { nome: tamanhoMl ? `Copo de açaí ${nome.trim()}` : nome.trim(), tamanhoMl };
}

/** "Montar o copo de 400 ml", "Montar a barca", "Montar: Milk-shake". */
export function textoMontar(nome: string, v: Vocabulario = VOCABULARIOS.acaiteria): string {
  if (v.temMl && tamanhoDoNome(nome)) return `Montar o copo de ${nome.trim()}`;
  const n = normalizarNome(nome);
  if (n === "barca") return "Montar a barca";
  if (n === "combo") return "Montar o combo";
  return `Montar: ${nome.trim()}`;
}

/* ------------------------------------------------------------------ */
/* O quadro                                                            */
/* ------------------------------------------------------------------ */

export type ProximoPasso =
  | { tipo: "ficha"; id: string; texto: string }
  | { tipo: "planejado"; id: string; nome: string; texto: string }
  | { tipo: "sem_nome"; texto: string };

/** Onde o próximo passo leva. Só preço de exemplo pendente leva aos ingredientes. */
export function linkDoPasso(p: Pick<Progresso, "proximo" | "fichas">): { texto: string; href: string } | null {
  const q = p.proximo;
  if (q) return { texto: q.texto, href: q.tipo === "ficha" ? `/fichas?copo=${q.id}` : "/fichas" };
  return p.fichas.some((f) => f.pendencia === "precos_de_exemplo")
    ? { texto: "Conferir os preços de exemplo", href: "/insumos" }
    : null;
}

export interface Progresso {
  montados: number;
  total: number;
  fichas: { ficha: FichaRow; pendencia: Pendencia | null }[];
  planejados: ItemPlanejado[];
  semNome: number;
  proximo: ProximoPasso | null;
}

/**
 * Planejado que ainda não virou copo. Um copo do mesmo tamanho ou nome
 * criado por outro caminho (cardápio padrão, "Novo copo") já cumpre o
 * planejado: sem isso, "300 ml" apareceria pronto e faltando ao mesmo tempo.
 */
export function planejadosPendentes(planejados: ItemPlanejado[], fichas: FichaRow[]): ItemPlanejado[] {
  const existe = new Set(fichas.map((f) => f.id));
  const ligadas = new Set(planejados.filter((p) => !p.descartado && p.ficha_id).map((p) => p.ficha_id));
  const livres = fichas.filter((f) => !ligadas.has(f.id));
  return planejados.filter((p) => {
    if (p.descartado || (p.ficha_id && existe.has(p.ficha_id))) return false;
    const ml = tamanhoDoNome(p.nome);
    const nome = normalizarNome(p.nome);
    const k = livres.findIndex((f) => (ml !== null && f.tamanho_ml === ml) || normalizarNome(f.nome_prato) === nome);
    if (k < 0) return true;
    livres.splice(k, 1);
    return false;
  });
}

export function calcularProgresso(p: {
  declarado: number;
  fichas: FichaRow[];
  insumoPorId: Map<string, InsumoRow>;
  planejados: ItemPlanejado[];
  exemplos: Map<string, number>;
  vocab?: Vocabulario;
}): Progresso {
  const fichas = p.fichas.map((ficha) => ({ ficha, pendencia: pendenciaDaFicha(ficha, p.insumoPorId, p.exemplos) }));
  const planejados = planejadosPendentes(p.planejados, p.fichas);
  const conhecidos = fichas.length + planejados.length;
  // Montou mais do que declarou? O total sobe junto: nunca "12 de 10".
  const total = Math.max(p.declarado, conhecidos);
  const semNome = total - conhecidos;

  // Primeiro termina o que começou; preço de exemplo se resolve em outra tela.
  const aberta = fichas.find((f) => f.pendencia && f.pendencia !== "precos_de_exemplo");
  const plano = planejados[0];
  const proximo: ProximoPasso | null = aberta
    ? { tipo: "ficha", id: aberta.ficha.id, texto: `Terminar: ${aberta.ficha.nome_prato}` }
    : plano
      ? { tipo: "planejado", id: plano.id, nome: plano.nome, texto: textoMontar(plano.nome, p.vocab) }
      : semNome > 0
        ? { tipo: "sem_nome", texto: "Montar o próximo item" }
        : null;

  return { montados: fichas.filter((f) => f.pendencia === null).length, total, fichas, planejados, semNome, proximo };
}

/* ------------------------------------------------------------------ */
/* Quem vê a pergunta                                                  */
/* ------------------------------------------------------------------ */

/**
 * "tela"  = conta nova: pergunta antes de tudo.
 * "faixa" = conta que já existia: pergunta uma vez, com "Agora não".
 * Sem a data de corte (migração pendente), ninguém é tratado como novo.
 */
export function comoPerguntar(
  r: { itens_cardapio: number | null; itens_cardapio_adiado_em: string | null; created_at: string | null },
  desde: string | null
): "tela" | "faixa" | null {
  if (r.itens_cardapio !== null) return null;
  if (desde && r.created_at && Date.parse(r.created_at) >= Date.parse(desde)) return "tela";
  return r.itens_cardapio_adiado_em ? null : "faixa";
}

/** Rascunho da pergunta, guardado no aparelho até a pessoa terminar. */
export interface Rascunho {
  numero: number;
  nomes: string[];
}

export function lerRascunho(texto: string | null): Rascunho {
  try {
    const r = JSON.parse(texto ?? "") as Partial<Rascunho>;
    const nomes = Array.isArray(r.nomes)
      ? r.nomes.filter((x): x is string => typeof x === "string" && x.trim() !== "").slice(0, MAX_ITENS)
      : [];
    const n = Math.trunc(Number(r.numero));
    return { nomes, numero: limitarItens(Number.isFinite(n) ? n : 1, nomes.length) };
  } catch {
    return { numero: 1, nomes: [] };
  }
}

/** O número nunca fica abaixo do que já está na lista, nem fora de 1 a 300. */
export function limitarItens(n: number, minimo = 1): number {
  return Math.min(MAX_ITENS, Math.max(1, minimo, Math.trunc(n) || 1));
}
