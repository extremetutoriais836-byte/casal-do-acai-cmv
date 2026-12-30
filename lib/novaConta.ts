/**
 * "Nova conta do CMV" (Etapa 3B): cada copo na conta de sempre (regra 1) e na
 * nova (regra 2), lado a lado, antes de a loja decidir. Módulo puro.
 */

import type { RegraCmv, ResultadoCopo } from "./calculo";
import { emCadaCanal, type Canal, type PrecoNoCanal } from "./canais";
import type { FichaRow, InsumoRow } from "./cardapio";
import { faltaNoCadastro, type ItemCardapio } from "./cardapioVisual";
import { perguntarLucro } from "./lucro";

export interface LadoDaConta {
  custo: number;
  /** Vazio = sem preço (cadastro incompleto ou lucro por confirmar). */
  precos: PrecoNoCanal[];
  confirmarLucro: boolean;
}

export interface CopoComparado {
  ficha: FichaRow;
  motivo: ItemCardapio["motivo"];
  temAdicionais: boolean;
  antes: LadoDaConta;
  nova: LadoDaConta;
  mudaPreco: boolean;
}

export interface Comparacao {
  copos: CopoComparado[];
  /** Copos com preço nos dois lados. */
  comparaveis: number;
  mudamPreco: number;
  /** Quanto o custo muda por copo, em média (negativo = fica menor). */
  diferencaMedia: number;
}

export function compararContas(p: {
  fichas: FichaRow[];
  insumoPorId: Map<string, InsumoRow>;
  canais: Canal[];
  calcular: (f: FichaRow, regra: RegraCmv, canal: Canal) => ResultadoCopo;
}): Comparacao {
  const copos = p.fichas
    .filter((f) => f.itens.length > 0)
    .map((ficha): CopoComparado => {
      const motivo = faltaNoCadastro(ficha, p.insumoPorId);
      const lado = (regra: RegraCmv): LadoDaConta => {
        // O custo e a pergunta do lucro não dependem do lugar de venda.
        const r = p.calcular(ficha, regra, p.canais[0]);
        const confirmarLucro = motivo === null && perguntarLucro(r, ficha.alertas_confirmados);
        return {
          custo: r.custoCopo,
          confirmarLucro,
          precos: motivo !== null || confirmarLucro ? [] : emCadaCanal(p.canais, (c) => p.calcular(ficha, regra, c)),
        };
      };
      const [antes, nova] = [lado(1), lado(2)];
      return {
        ficha,
        motivo,
        temAdicionais: ficha.itens.some((i) => i.tipo === "adicional_gratis") && ficha.adicionais_gratis_max > 0,
        antes,
        nova,
        mudaPreco: antes.precos.some((a, k) => {
          const b = nova.precos[k]?.r;
          return Boolean(a.r && b && Math.abs(a.r.precoSugerido - b.precoSugerido) > 0.005);
        }),
      };
    })
    // Primeiro os que têm adicional grátis: é neles que o lojista responde algo.
    .sort((a, b) => Number(b.temAdicionais) - Number(a.temAdicionais));

  const comparaveis = copos.filter((c) => c.antes.precos.length > 0 && c.nova.precos.length > 0);
  return {
    copos,
    comparaveis: comparaveis.length,
    mudamPreco: comparaveis.filter((c) => c.mudaPreco).length,
    diferencaMedia:
      comparaveis.length > 0 ? comparaveis.reduce((a, c) => a + c.nova.custo - c.antes.custo, 0) / comparaveis.length : 0,
  };
}
