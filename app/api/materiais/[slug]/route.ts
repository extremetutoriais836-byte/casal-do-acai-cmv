import { NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/supabaseServer";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { BUCKET_MATERIAIS, materialPorSlug } from "@/lib/materiais";
import { lerConfigCobranca, temAcesso } from "@/lib/acesso";

/** O link assinado vale pouco: só o tempo de começar o download. */
const VALIDADE_S = 120;

/**
 * GET /api/materiais/<slug> -> redireciona para o PDF.
 *
 * É aqui que o bônus fica protegido de verdade: a tela de compra esconde o
 * app, mas quem decide se o arquivo sai é o servidor — sessão válida, conta
 * não bloqueada e, com a cobrança ligada, acesso pago. O link gerado expira
 * em 2 minutos, então repassá-lo não adianta.
 */
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  // ?link=1: a tela pede o link em JSON, para mostrar erro na própria tela
  // em vez de abrir uma página de erro crua. Sem ele, redireciona direto.
  const comoJson = new URL(request.url).searchParams.get("link") === "1";
  const material = materialPorSlug(slug);
  if (!material) return NextResponse.json({ erro: "Material não encontrado." }, { status: 404 });

  const supabase = await getSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login", request.url));

  try {
    const admin = getSupabaseAdmin();
    const [cobranca, { data: r }] = await Promise.all([
      lerConfigCobranca(admin),
      admin.from("restaurantes").select("acesso, acesso_ate, bloqueado").eq("id", user.id).maybeSingle(),
    ]);
    if (!r || !temAcesso(r, cobranca)) {
      return NextResponse.json(
        { erro: "Os bônus fazem parte da assinatura. Assine ou renove para baixar." },
        { status: 403 }
      );
    }

    const { data, error } = await admin.storage
      .from(BUCKET_MATERIAIS)
      .createSignedUrl(material.arquivo, VALIDADE_S, { download: material.nomeDownload });
    if (error || !data) {
      return NextResponse.json(
        { erro: "Este material ainda não foi publicado. Volte em breve." },
        { status: 404 }
      );
    }
    if (comoJson) return NextResponse.json({ url: data.signedUrl });
    return NextResponse.redirect(data.signedUrl);
  } catch (e) {
    console.error("[materiais] download:", e);
    return NextResponse.json({ erro: "Falha ao gerar o download. Tente de novo." }, { status: 500 });
  }
}
