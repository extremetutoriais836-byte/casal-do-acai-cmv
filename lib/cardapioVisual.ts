/**
 * "Seu cardápio" (Etapa 3E): em que pé está cada item e o que falta.
 * Módulo puro: os preços vêm prontos do motor.
 */

import type { ResultadoCopo } from "./calculo";
import type { PrecoNoCanal } from "./canais";
import { todosOsItens, usaInsumo, type FichaRow, type InsumoRow } from "./cardapio";
import { precoPorConferirAqui } from "./conferencia";
import { perguntarLucro } from "./lucro";
import { calcularProgresso, linkDoPasso, pendenciaDaFicha, type ItemPlanejado, type Pendencia, type Progresso } from "./progresso";
import { revisar } from "./revisao";
import type { FaixaInsumo } from "./sanidade";
import type { Nicho } from "./categorias";
import { vocabulario } from "./vocabulario";

/**
 *  incompleto  falta comida, embalagem, preço ou um ingrediente: SEM preço
 *  lucro       o lucro pedido passa de 2× o custo e ninguém confirmou: SEM preço
 *  exemplo     tem preço, mas com ingrediente do cardápio de exemplo
 *  revisar     tem preço, mas "Revisar meu cadastro" tem pergunta sobre ele
 *  certo       pode ir para o cardápio
 */
export type EstadoItem = "incompleto" | "lucro" | "exemplo" | "revisar" | "certo";

export interface ItemCardapio {
  ficha: FichaRow;
  /** O copo no canal principal. */
  r: ResultadoCopo;
  /** Um por canal ligado; vazio quando o item não tem preço. */
  precos: PrecoNoCanal[];
  estado: EstadoItem;
  motivo: Exclude<Pendencia, "precos_de_exemplo"> | null;
  tamanhoMl: number | null;
}

export type PassoCardapio = { texto: string; href: string };

export interface CardapioVisual {
  itens: ItemCardapio[];
  certos: number;
  total: number;
  planejados: ItemPlanejado[];
  semNome: number;
  proximo: PassoCardapio | null;
}

/** O que impede de confiar no custo. Preço de exemplo não entra: ele só avisa. */
export function faltaNoCadastro(f: FichaRow, insumoPorId: Map<string, InsumoRow>): ItemCardapio["motivo"] {
  const p = pendenciaDaFicha(f, insumoPorId, new Map());
  return p === "precos_de_exemplo" ? null : p;
}

export function temPreco(i: ItemCardapio): boolean {
  return i.estado !== "incompleto" && i.estado !== "lucro";
}

/** "Copo de açaí 500 ml" -> 500, "Pote 1 litro" -> 1000. Só para o desenho. */
export function tamanhoNoNome(nome: string): number | null {
  const m = nome.toLowerCase().match(/(\d+(?:[.,]\d+)?)\s*(ml|litros?|l)(?![a-zà-ú])/);
  if (!m) return null;
  const n = Number(m[1].replace(",", ".")) * (m[2] === "ml" ? 1 : 1000);
  return n >= 30 && n <= 5000 ? Math.round(n) : null;
}

export function montarCardapioVisual(p: {
  fichas: FichaRow[];
  insumos: InsumoRow[];
  insumoPorId: Map<string, InsumoRow>;
  /** Preço em cada canal ligado e resultado no principal, por ficha. */
  calcular: (f: FichaRow) => { r: ResultadoCopo; precos: PrecoNoCanal[] };
  declarado: number | null;
  planejados: ItemPlanejado[];
  exemplos: Map<string, number>;
  faixas: FaixaInsumo[];
  /** Ausente = açaiteria. */
  nicho?: Nicho;
}): CardapioVisual {
  const { insumoPorId, exemplos } = p;
  const revisao = revisar({ insumos: p.insumos, fichas: p.fichas, faixas: p.faixas, exemplos, nicho: p.nicho });
  const comAlerta = new Set([
    ...revisao.copos.map((c) => c.ficha.id),
    ...revisao.ingredientes.flatMap((c) => p.fichas.filter((f) => usaInsumo(f, c.insumo.id, insumoPorId)).map((f) => f.id)),
  ]);

  const itens = p.fichas.map((ficha): ItemCardapio => {
    const { r, precos } = p.calcular(ficha);
    const motivo = faltaNoCadastro(ficha, insumoPorId);
    const estado: EstadoItem =
      motivo || r.incompleto
        ? "incompleto"
        : perguntarLucro(r, ficha.alertas_confirmados)
          ? "lucro"
          : todosOsItens(ficha).some((it) => precoPorConferirAqui(insumoPorId.get(it.insumo_id)!, insumoPorId, exemplos))
            ? "exemplo"
            : comAlerta.has(ficha.id) || ficha.produtos?.some((x) => comAlerta.has(x.produto_id))
              ? "revisar"
              : "certo";
    const semPreco = estado === "incompleto" || estado === "lucro";
    return { ficha, r, precos: semPreco ? [] : precos, estado, motivo, tamanhoMl: ficha.tamanho_ml ?? tamanhoNoNome(ficha.nome_prato) };
  });

  const q = calcularProgresso({
    declarado: p.declarado ?? 0,
    fichas: p.fichas,
    insumoPorId,
    planejados: p.planejados,
    exemplos,
    vocab: vocabulario(p.nicho),
  });
  return {
    itens,
    certos: itens.filter((i) => i.estado === "certo").length,
    total: q.total,
    planejados: q.planejados,
    semNome: q.semNome,
    proximo: passo(q, itens),
  };
}

function passo(q: Progresso, itens: ItemCardapio[]): PassoCardapio | null {
  const p = linkDoPasso(q);
  if (p) return p;
  if (itens.some((i) => i.estado === "exemplo")) return { texto: "Conferir os preços de exemplo", href: "/insumos" };
  if (itens.some((i) => i.estado === "revisar")) return { texto: "Revisar meu cadastro", href: "/revisar" };
  return null;
}
