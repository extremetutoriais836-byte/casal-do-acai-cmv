import type { SupabaseClient } from "@supabase/supabase-js";
import type { FichaRow, InsumoRow, ItemRow } from "./cardapio";
import { getConfigApp } from "./config";
import { revisar } from "./revisao";
import { carregarTemplates, precosDeExemplo } from "./templates";

const PAGINA = 1000;

/** Lê a tabela inteira: o PostgREST devolve no máximo 1000 linhas por vez. */
async function lerTudo<T>(admin: SupabaseClient, tabela: string, colunas: string): Promise<T[]> {
  const tudo: T[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await admin.from(tabela).select(colunas).order("id").range(de, de + PAGINA - 1);
    if (error) throw error;
    const linhas = (data ?? []) as unknown as T[];
    tudo.push(...linhas);
    if (linhas.length < PAGINA) return tudo;
  }
}

/**
 * Quantos cartões cada conta tem em "Revisar meu cadastro", pelas mesmas
 * regras da tela dela. SERVER-ONLY: recebe o cliente com service role.
 */
export async function alertasPorConta(admin: SupabaseClient): Promise<Map<string, number>> {
  type ComLoja<T> = T & { restaurante_id: string };
  const [config, templates, insumos, fichas, itens] = await Promise.all([
    getConfigApp(admin),
    carregarTemplates(admin),
    lerTudo<ComLoja<InsumoRow>>(
      admin,
      "insumos",
      "id, restaurante_id, nome, unidade_medida, custo_por_unidade, preco_pago, quantidade_embalagem, como_compra, " +
        "categoria, compra_quantidade, compra_unidade, rendimento_origem, conferido_em, oculto, alertas_confirmados"
    ),
    lerTudo<ComLoja<Omit<FichaRow, "itens">>>(
      admin,
      "fichas_tecnicas",
      "id, restaurante_id, nome_prato, preco_venda, tamanho_ml, adicionais_gratis_max, meta_lucro, ordem, origem_template, alertas_confirmados"
    ),
    lerTudo<ItemRow & { ficha_tecnica_id: string }>(
      admin,
      "ingredientes_ficha",
      "id, ficha_tecnica_id, insumo_id, quantidade_utilizada, tipo"
    ),
  ]);
  const exemplos = precosDeExemplo(templates);
  const porFicha = Map.groupBy(itens, (i) => i.ficha_tecnica_id);
  const insumosDe = Map.groupBy(insumos, (i) => i.restaurante_id);
  const fichasDe = Map.groupBy(fichas, (f) => f.restaurante_id);
  return new Map(
    [...insumosDe].map(([loja, dela]) => [
      loja,
      revisar({
        insumos: dela,
        fichas: (fichasDe.get(loja) ?? []).map((f) => ({ ...f, itens: porFicha.get(f.id) ?? [] })),
        faixas: config.faixasInsumo,
        exemplos,
      }).total,
    ])
  );
}
