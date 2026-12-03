import { NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/supabaseServer";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { isAdminEmail } from "@/lib/admin";
import { BUCKET_MATERIAIS, materialPorSlug } from "@/lib/materiais";

/**
 * POST /api/admin/materiais { slug } -> { path, token }
 *
 * Gera um link assinado de UPLOAD para o PDF daquele material. O navegador
 * do admin manda o arquivo direto para o Storage com esse token — o PDF não
 * passa pelo servidor do app, que na Vercel recusa corpo acima de ~4,5 MB.
 * `upsert` deixa substituir um PDF já publicado.
 */
export async function POST(request: Request) {
  const supabase = await getSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!isAdminEmail(user?.email)) {
    return NextResponse.json({ erro: "Acesso restrito." }, { status: 403 });
  }

  const { slug } = (await request.json().catch(() => ({}))) as { slug?: string };
  const material = slug ? materialPorSlug(slug) : undefined;
  if (!material) return NextResponse.json({ erro: "Material desconhecido." }, { status: 400 });

  try {
    const admin = getSupabaseAdmin();
    const { data, error } = await admin.storage
      .from(BUCKET_MATERIAIS)
      .createSignedUploadUrl(material.arquivo, { upsert: true });
    if (error || !data) throw error ?? new Error("sem link");
    return NextResponse.json({ path: data.path, token: data.token });
  } catch (e) {
    return NextResponse.json({ erro: (e as Error).message || "Falha." }, { status: 500 });
  }
}
