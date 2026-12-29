import { NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/supabaseServer";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

/** Opiniões que uma conta pode mandar por dia. */
const POR_DIA = 3;

/** POST { nota 1-5, mudouPreco?, comentario?, podeChamar } -> grava a opinião. A conta vem da sessão. */
export async function POST(request: Request) {
  const supabase = await getSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ erro: "Entre na sua conta." }, { status: 401 });

  const b = ((await request.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  const nota = b.nota;
  if (!(typeof nota === "number" && Number.isInteger(nota) && nota >= 1 && nota <= 5)) {
    return NextResponse.json({ erro: "Escolha uma nota de 1 a 5." }, { status: 400 });
  }
  const comentario = typeof b.comentario === "string" ? b.comentario.trim().slice(0, 1000) : "";

  try {
    const admin = getSupabaseAdmin();
    const { data: conta } = await admin
      .from("restaurantes")
      .select("id, feedback_pendente")
      .eq("id", user.id)
      .maybeSingle();
    if (!conta) return NextResponse.json({ erro: "Conta não encontrada." }, { status: 404 });
    const { count } = await admin
      .from("feedbacks")
      .select("id", { count: "exact", head: true })
      .eq("restaurante_id", user.id)
      .gte("criado_em", new Date(Date.now() - 86_400_000).toISOString());
    if ((count ?? 0) >= POR_DIA) {
      return NextResponse.json({ erro: "Já recebemos sua opinião hoje. Obrigado!" }, { status: 429 });
    }
    const { error } = await admin.from("feedbacks").insert({
      restaurante_id: user.id,
      nota,
      mudou_preco: typeof b.mudouPreco === "boolean" ? b.mudouPreco : null,
      comentario: comentario || null,
      pode_chamar: b.podeChamar === true,
      origem: (conta as { feedback_pendente: boolean }).feedback_pendente ? "dias_extras" : "menu",
    });
    if (error) throw error;
    await admin.from("restaurantes").update({ feedback_pendente: false }).eq("id", user.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[feedback]", e);
    return NextResponse.json({ erro: "Não foi possível enviar agora. Tente de novo." }, { status: 500 });
  }
}
