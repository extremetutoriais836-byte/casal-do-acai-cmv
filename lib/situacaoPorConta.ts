import type { SupabaseClient } from "@supabase/supabase-js";
import { ligarCombos, resolverReceitas, type FichaRow, type InsumoRow, type ItemReceita, type ItemRow, type LinhaCombo } from "./cardapio";
import type { ConfigApp } from "./config";
import { calcularProgresso, type ItemPlanejado } from "./progresso";
import { revisar } from "./revisao";
import { carregarTemplates, precosDeExemplo } from "./templates";
import { nichoDe } from "./vocabulario";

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

export interface SituacaoConta {
  /** Cartões em "Revisar meu cadastro", pelas mesmas regras da tela dela. */
  alertas: number;
  insumos: number;
  montados: number;
  total: number;
}

/**
 * Em que pé está cada conta: o que tem para revisar e quantos itens montou.
 * SERVER-ONLY: recebe o cliente com service role.
 */
export async function situacaoPorConta(
  admin: SupabaseClient,
  config: ConfigApp,
  lojas: { id: string; itens_cardapio: number | null; nicho?: string | null }[]
): Promise<Map<string, SituacaoConta>> {
  type ComLoja<T> = T & { restaurante_id: string };
  const [templates, insumos, fichas, itens, receitas, combos, planejados] = await Promise.all([
    carregarTemplates(admin),
    lerTudo<ComLoja<InsumoRow>>(
      admin,
      "insumos",
      "id, restaurante_id, nome, unidade_medida, custo_por_unidade, preco_pago, quantidade_embalagem, como_compra, " +
        "categoria, compra_quantidade, compra_unidade, rendimento_origem, conferido_em, oculto, alertas_confirmados, receita"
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
    lerTudo<ItemReceita>(admin, "itens_receita", "id, receita_id, insumo_id, quantidade, unidade"),
    lerTudo<LinhaCombo>(admin, "itens_combo", "id, ficha_tecnica_id, produto_id, quantidade"),
    lerTudo<ComLoja<ItemPlanejado>>(admin, "itens_planejados", "id, restaurante_id, nome, ficha_id, descartado"),
  ]);
  const exemplos = precosDeExemplo(templates);
  const porFicha = Map.groupBy(itens, (i) => i.ficha_tecnica_id);
  const combosDe = Map.groupBy(combos, (c) => c.ficha_tecnica_id);
  const insumosDe = Map.groupBy(insumos, (i) => i.restaurante_id);
  const fichasDe = Map.groupBy(fichas, (f) => f.restaurante_id);
  const planejadosDe = Map.groupBy(planejados, (p) => p.restaurante_id);
  return new Map(
    lojas.map(({ id, itens_cardapio, nicho }) => {
      const dela = resolverReceitas(insumosDe.get(id) ?? [], receitas);
      const soItens = (fichasDe.get(id) ?? []).map((f) => ({ ...f, itens: porFicha.get(f.id) ?? [] }));
      const copos = ligarCombos(soItens, soItens.flatMap((f) => combosDe.get(f.id) ?? []));
      const { montados, total } = calcularProgresso({
        declarado: itens_cardapio ?? 0,
        fichas: copos,
        insumoPorId: new Map(dela.map((i) => [i.id, i])),
        planejados: planejadosDe.get(id) ?? [],
        exemplos,
      });
      const alertas = revisar({ insumos: dela, fichas: copos, faixas: config.faixasInsumo, exemplos, nicho: nichoDe(nicho) }).total;
      return [id, { alertas, insumos: dela.length, montados, total }];
    })
  );
}
