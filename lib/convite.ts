import type { SupabaseClient } from "@supabase/supabase-js";
import { MAX_DIAS_TESTE } from "./acesso";

/**
 * Links personalizados: /convite/<codigo> abre a mesma página de venda com
 * outra quantidade de dias grátis. O navegador só carrega o CÓDIGO; quantos
 * dias ele vale — e se ainda vale — quem diz é o servidor, na página, no
 * cadastro e de novo na hora do cartão.
 */

export interface LinkTeste {
  codigo: string;
  nome: string;
  dias: number;
  ativo: boolean;
  limite_usos: number | null;
  expira_em: string | null;
  criado_em: string;
}

export type SituacaoLink = "valendo" | "desativado" | "expirado" | "esgotado";

const FORMATO = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;

/** O código como veio da URL -> o código gravado; null se não pode ser um. */
export function normalizarCodigo(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const c = v.trim().toLowerCase();
  return FORMATO.test(c) ? c : null;
}

/** "Clientes da Locus — Janeiro" -> "clientes-da-locus-janeiro". */
export function sugerirCodigo(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 40)
    .replace(/^-+|-+$/g, "");
}

export function situacaoDoLink(
  l: Pick<LinkTeste, "ativo" | "limite_usos" | "expira_em">,
  usados: number,
  agora: Date
): SituacaoLink {
  if (!l.ativo) return "desativado";
  if (l.expira_em && new Date(l.expira_em).getTime() <= agora.getTime()) return "expirado";
  if (l.limite_usos !== null && usados >= l.limite_usos) return "esgotado";
  return "valendo";
}

/** Inteiro de 1 a 90, ou null. */
export function diasValidos(v: unknown): number | null {
  return typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= MAX_DIAS_TESTE ? v : null;
}

/**
 * Quantos dias o link vale AGORA; null = não existe ou não vale mais, e quem
 * chama usa os dias padrão. "Usado" = conta que começou o teste por ele.
 */
export async function diasDoLink(
  admin: SupabaseClient,
  codigo: unknown,
  agora: Date = new Date()
): Promise<number | null> {
  const c = normalizarCodigo(codigo);
  if (!c) return null;
  const { data } = await admin.from("links_teste").select("*").eq("codigo", c).maybeSingle();
  const link = data as LinkTeste | null;
  if (!link) return null;
  let usados = 0;
  if (link.limite_usos !== null) {
    const { count } = await admin
      .from("restaurantes")
      .select("id", { count: "exact", head: true })
      .eq("link_teste", c)
      .not("teste_ate", "is", null);
    usados = count ?? 0;
  }
  return situacaoDoLink(link, usados, agora) === "valendo" ? link.dias : null;
}
