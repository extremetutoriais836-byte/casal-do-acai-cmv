import { NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/supabaseServer";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { BUCKET_MATERIAIS, MATERIAIS } from "@/lib/materiais";
import { bonusLiberado, lerConfigCobranca } from "@/lib/acesso";
import { STATUS_PAGOS } from "@/lib/asaas";

/**
 * GET /api/materiais -> quais materiais já têm o PDF no ar.
 *
 * O bucket é privado (sem policy de leitura), então só a service role
 * consegue listá-lo. Esta rota devolve apenas "existe / tamanho" — nunca o
 * arquivo nem um link. O link sai de /api/materiais/<slug>, que confere o
 * acesso pago.
 */
export async function GET() {
  const supabase = await getSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ erro: "Entre na sua conta." }, { status: 401 });

  try {
    const admin = getSupabaseAdmin();
    const [{ data, error }, cobranca, { data: r }, { count: pagos }] = await Promise.all([
      admin.storage.from(BUCKET_MATERIAIS).list("", { limit: 100 }),
      lerConfigCobranca(admin),
      admin.from("restaurantes").select("acesso, acesso_ate, bloqueado").eq("id", user.id).maybeSingle(),
      admin
        .from("compras")
        .select("id", { count: "exact", head: true })
        .eq("restaurante_id", user.id)
        .in("status", [...STATUS_PAGOS]),
    ]);
    if (error) throw error;
    const porNome = new Map(
      (data ?? []).map((f) => [f.name, Number((f.metadata as { size?: number } | null)?.size) || 0])
    );
    return NextResponse.json({
      liberado: Boolean(r) && bonusLiberado(r!, cobranca, (pagos ?? 0) > 0),
      materiais: MATERIAIS.map((m) => ({
        slug: m.slug,
        disponivel: porNome.has(m.arquivo),
        tamanho: porNome.get(m.arquivo) ?? 0,
      })),
    });
  } catch (e) {
    console.error("[materiais] listar:", e);
    // Sem conseguir listar, a tela mostra tudo como "em breve" — não quebra.
    return NextResponse.json({ materiais: [], erro: "indisponível" }, { status: 200 });
  }
}
