import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Leitura da configuração de cobrança — SERVER-ONLY, com o cliente de
 * service role. Também usada pelas rotas de download dos bônus.
 */
export interface ConfigCobranca {
  ativa: boolean;
  preco: number | null;
}

export async function lerConfigCobranca(admin: SupabaseClient): Promise<ConfigCobranca> {
  const { data } = await admin
    .from("config_app")
    .select("chave, valor")
    .in("chave", ["cobranca_ativa", "preco_acesso"]);
  const m = new Map(((data ?? []) as { chave: string; valor: unknown }[]).map((r) => [r.chave, r.valor]));
  const preco = Number(m.get("preco_acesso"));
  return {
    ativa: m.get("cobranca_ativa") === true,
    preco: Number.isFinite(preco) && preco > 0 ? preco : null,
  };
}

/** A conta pode usar o app (e baixar os bônus)? */
export function temAcesso(
  r: { acesso?: string | null; bloqueado?: boolean | null },
  cobranca: ConfigCobranca
): boolean {
  if (r.bloqueado) return false;
  if (!cobranca.ativa) return true;
  return r.acesso === "liberado";
}
