import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizarNome } from "./categorias";
import type { ItemPlanejado } from "./progresso";

/** Leitura e gravação da lista de espera (`itens_planejados`). */

export async function carregarPlanejados(supabase: SupabaseClient, restauranteId: string): Promise<ItemPlanejado[]> {
  const { data, error } = await supabase
    .from("itens_planejados")
    .select("id, nome, ficha_id, descartado")
    .eq("restaurante_id", restauranteId)
    .order("criado_em")
    .order("id");
  if (error) throw error;
  return (data as ItemPlanejado[]) ?? [];
}

/**
 * Acrescenta à lista só os nomes que ainda não estão nela. Se a internet
 * cair entre a lista e o número, repetir não duplica nada.
 */
export async function acrescentarPlanejados(supabase: SupabaseClient, restauranteId: string, nomes: string[]) {
  if (nomes.length === 0) return;
  const jaTem = new Set((await carregarPlanejados(supabase, restauranteId)).map((p) => normalizarNome(p.nome)));
  // Datas crescentes: a lista volta na ordem em que foi escolhida.
  const agora = Date.now();
  const novos = nomes
    .filter((n) => !jaTem.has(normalizarNome(n)))
    .map((nome, k) => ({ restaurante_id: restauranteId, nome: nome.trim(), criado_em: new Date(agora + k).toISOString() }));
  if (novos.length === 0) return;
  const { error } = await supabase.from("itens_planejados").insert(novos);
  if (error) throw error;
}
