import type { InsumoRow } from "./cardapio";
import { categoriaPeloNome, normalizarNome } from "./categorias";
import { categoriaSalva } from "./sanidade";
import { comoUnidade, dimensao } from "./unidades";

/**
 * Embalagem, comida ou null (não dá para saber). Pote e saco vendidos por
 * UNIDADE são embalagem mesmo com nome de comida ("Pote para açaí 500 ml"),
 * a menos que o lojista tenha escolhido o tipo.
 */
export function papelDoInsumo(i: InsumoRow): "comida" | "embalagem" | null {
  if (i.receita) return "comida";
  const escolhida = categoriaSalva(i.categoria);
  const porUnidade = dimensao(comoUnidade(i.unidade_medida)) === "contagem";
  if (escolhida === undefined && porUnidade && /(^|[^a-z0-9])(pote|saco|saquinho)s?($|[^a-z0-9])/.test(normalizarNome(i.nome))) {
    return "embalagem";
  }
  const categoria = escolhida === undefined ? categoriaPeloNome(i.nome) : escolhida;
  if (categoria === "embalagem") return "embalagem";
  if (categoria) return "comida";
  // Não reconhecido: o que se pesa ou mede em ml é comida; por unidade, não se sabe.
  return porUnidade ? null : "comida";
}
