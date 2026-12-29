import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { adminDaSessao } from "@/lib/adminSessao";

/** GET -> as opiniões, da mais nova para a mais antiga, com nome e WhatsApp. */
export async function GET() {
  if (!(await adminDaSessao())) return NextResponse.json({ erro: "Acesso restrito." }, { status: 403 });
  const { data, error } = await getSupabaseAdmin()
    .from("feedbacks")
    .select("id, nota, mudou_preco, comentario, pode_chamar, origem, criado_em, restaurantes(nome, nome_loja, telefone)")
    .order("criado_em", { ascending: false })
    .limit(200);
  if (error) {
    console.error("[admin feedback]", error);
    return NextResponse.json({ erro: "Falha ao ler as opiniões." }, { status: 500 });
  }
  return NextResponse.json({ feedbacks: data ?? [] });
}
