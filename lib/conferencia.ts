/**
 * Etapa 1 em ordem (Etapa 2C-2): os copos só abrem depois que os
 * ingredientes são do lojista, não do cardápio de exemplo. Módulo puro.
 *
 * Só tranca conta criada depois de `config_app.etapas_em_ordem_desde`.
 * Concluída uma vez (`insumos_concluidos_em`), não volta a fechar.
 */

import type { InsumoRow } from "./cardapio";
import { papelDoInsumo } from "./papel";
import { falar, VOCABULARIOS } from "./vocabulario";
import { conferirInsumo, deInsumoSalvo } from "./sanidade";
import { ehPrecoDeExemplo } from "./templates";
import { diasDesdeVisita } from "./visita";

/** Preço que veio do cardápio padrão e ninguém trocou nem confirmou. */
export function precoPorConferir(i: InsumoRow, exemplos: Map<string, number>): boolean {
  return !i.oculto && !i.receita && !i.conferido_em && ehPrecoDeExemplo(i.nome, i.preco_pago, exemplos);
}

/** O mesmo, olhando também dentro da receita: massa com farinha de exemplo ainda não é o preço da loja. */
export function precoPorConferirAqui(i: InsumoRow, porId: Map<string, InsumoRow>, exemplos: Map<string, number>): boolean {
  return (
    precoPorConferir(i, exemplos) ||
    (i.itens_receita ?? []).some((r) => {
      const x = porId.get(r.insumo_id);
      return x !== undefined && precoPorConferir(x, exemplos);
    })
  );
}

export function temBloqueio(i: InsumoRow): boolean {
  return conferirInsumo(deInsumoSalvo(i)).some((a) => a.nivel === "bloqueia");
}

export interface Conferencia {
  /** Ingredientes que aparecem nas listas (sem os "não uso"). */
  total: number;
  conferidos: number;
  /** Preço de exemplo ou bloqueio: o que ainda pede uma resposta. */
  porConferir: { insumo: InsumoRow; bloqueado: boolean }[];
  temComida: boolean;
  temEmbalagem: boolean;
}

export function conferenciaDe(insumos: InsumoRow[], exemplos: Map<string, number>): Conferencia {
  const visiveis = insumos.filter((i) => !i.oculto);
  // Receita não tem preço de compra: o dela vem dos ingredientes, que já estão na lista.
  const comprados = visiveis.filter((i) => !i.receita);
  const porConferir = comprados.flatMap((insumo) => {
    const bloqueado = temBloqueio(insumo);
    return bloqueado || precoPorConferir(insumo, exemplos) ? [{ insumo, bloqueado }] : [];
  });
  const papeis = visiveis.map(papelDoInsumo);
  return {
    total: comprados.length,
    conferidos: comprados.length - porConferir.length,
    porConferir,
    temComida: papeis.includes("comida"),
    temEmbalagem: papeis.includes("embalagem"),
  };
}

/** O que falta para concluir a etapa 1, em frase. null = pode concluir. */
export function faltaParaConcluir(c: Conferencia, v = VOCABULARIOS.acaiteria): string | null {
  if (c.total === 0) return "Cadastre primeiro o que você usa: a comida e a embalagem.";
  if (c.porConferir.length > 0) {
    return c.porConferir.length === 1
      ? "Falta conferir 1 ingrediente. Ele está no começo desta página."
      : `Faltam ${c.porConferir.length} ingredientes para conferir. Eles estão no começo desta página.`;
  }
  if (!c.temComida) return falar(v, "Falta a comida: {comidas}… Cadastre pelo menos uma.");
  if (!c.temEmbalagem) return falar(v, "Falta a embalagem: {embalagens}… Ela também entra no custo.");
  return null;
}

/** Depois disto, vale lembrar de conferir os preços de compra. */
export const DIAS_PRECO_ANTIGO = 30;

/**
 * Há quantos dias o lojista não mexe em nenhum preço de compra nem confirma
 * um. null = não há o que conferir. Um preço conferido ontem já basta: o
 * aviso é para quem esqueceu, não para quem está em dia.
 */
export function diasSemConferir(insumos: InsumoRow[], agora: Date): number | null {
  const datas = insumos
    .filter((i) => !i.oculto && !i.receita)
    .flatMap((i) => [i.updated_at, i.conferido_em])
    .flatMap((d) => (d && !Number.isNaN(Date.parse(d)) ? [Date.parse(d)] : []));
  return datas.length === 0 ? null : diasDesdeVisita(new Date(Math.max(...datas)).toISOString(), agora);
}

/** Telas que só abrem com a etapa 1 concluída. */
export const ROTAS_DEPOIS_DOS_INGREDIENTES = ["/fichas", "/ficha-tecnica", "/custos-fixos", "/dashboard", "/nova-conta"];

/** Sem a data de corte (migração pendente), ninguém é trancado. */
export function etapasFechadas(
  r: { insumos_concluidos_em: string | null; created_at: string | null },
  desde: string | null
): boolean {
  if (r.insumos_concluidos_em || !desde || !r.created_at) return false;
  return Date.parse(r.created_at) >= Date.parse(desde);
}
