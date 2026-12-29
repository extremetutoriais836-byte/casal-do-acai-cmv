import { getSupabaseServer } from "./supabaseServer";
import { getSupabaseAdmin } from "./supabaseAdmin";
import { isAdminEmail } from "./admin";

/**
 * SERVER-ONLY. Quem está pedindo é admin? Duas condições, juntas:
 *   1. o e-mail da sessão está em ADMIN_EMAILS;
 *   2. a CONTA (user_id) está registrada em public.admins.
 *
 * O cadastro não confirma e-mail, então o e-mail sozinho não prova quem é.
 * Falha fechada: sem conseguir ler a tabela, ninguém é admin.
 */
export async function adminDaSessao(): Promise<{ id: string; email: string } | null> {
  const supabase = await getSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email || !isAdminEmail(user.email)) return null;
  try {
    const { data, error } = await getSupabaseAdmin()
      .from("admins")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle();
    if (error) throw error;
    return data ? { id: user.id, email: user.email } : null;
  } catch (e) {
    console.error("[admin] não consegui conferir a conta (rodou schema_seguranca.sql?):", e);
    return null;
  }
}
