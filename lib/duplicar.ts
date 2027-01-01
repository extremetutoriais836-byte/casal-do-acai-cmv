import type { FichaRow } from "./cardapio";

/**
 * Duplicar um item (Etapa 5): nome novo, mesmos ingredientes. Não vão junto
 * o preço cobrado hoje, as respostas "está certo" nem o vínculo com o
 * cardápio modelo: tudo isso é do item original.
 */
export function fichaDuplicada(f: FichaRow, restauranteId: string, nome: string, ordem: number) {
  return {
    restaurante_id: restauranteId,
    nome_prato: nome,
    preco_venda: 0,
    tamanho_ml: f.tamanho_ml,
    adicionais_gratis_max: f.adicionais_gratis_max,
    adicionais_media_qtd: f.adicionais_media_qtd ?? null,
    adicional_repete: f.adicional_repete ?? false,
    meta_lucro: f.meta_lucro,
    regra_combo: f.regra_combo ?? "soma",
    ordem,
  };
}

/** O combo leva os mesmos itens junto. */
export function combosDuplicados(f: FichaRow, fichaId: string) {
  return (f.produtos ?? []).map((p) => ({ ficha_tecnica_id: fichaId, produto_id: p.produto_id, quantidade: p.quantidade }));
}

export function itensDuplicados(f: FichaRow, fichaId: string) {
  return f.itens.map((i) => ({
    ficha_tecnica_id: fichaId,
    insumo_id: i.insumo_id,
    quantidade_utilizada: i.quantidade_utilizada,
    tipo: i.tipo,
    quase_sempre: i.quase_sempre ?? false,
  }));
}
