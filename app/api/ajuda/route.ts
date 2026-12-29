import { NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/supabaseServer";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { telefoneParaArmazenar, telefoneValido } from "@/lib/format";

/**
 * POST /api/ajuda { telefone? } -> "Travei, quero ajuda da Locus".
 *
 * Só registra o pedido, para a equipe ver no /admin e chamar. O telefone vem
 * quando a conta não tem um. A conta é a da sessão, nunca do corpo.
 */
export async function POST(request: Request) {
  const supabase = await getSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ erro: "Entre na sua conta para continuar." }, { status: 401 });

  const body = (await request.json().catch(() => ({}))) as { telefone?: unknown };
  const telefone = typeof body.telefone === "string" ? body.telefone : null;
  if (telefone !== null && !telefoneValido(telefone)) {
    return NextResponse.json({ erro: "Confira o número: DDD e celular." }, { status: 400 });
  }

  try {
    const admin = getSupabaseAdmin();
    if (telefone !== null) {
      const { error } = await admin
        .from("restaurantes")
        .update({ telefone: telefoneParaArmazenar(telefone) })
        .eq("id", user.id);
      if (error) throw error;
    }
    // Tocar duas vezes no mesmo dia é o mesmo pedido.
    const { data: recente, error: e1 } = await admin
      .from("contatos_cs")
      .select("id")
      .eq("restaurante_id", user.id)
      .eq("motivo", "pediu_ajuda")
      .gte("criado_em", new Date(Date.now() - 86_400_000).toISOString())
      .limit(1);
    if (e1) throw e1;
    if (!recente?.length) {
      const { error } = await admin
        .from("contatos_cs")
        .insert({ restaurante_id: user.id, por: user.id, motivo: "pediu_ajuda" });
      if (error) throw error;
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[ajuda] não registrou:", e);
    return NextResponse.json({ erro: "Não deu para enviar o pedido. Tente de novo." }, { status: 500 });
  }
}
