import { NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/supabaseServer";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { BUCKET_MATERIAIS, materialPorSlug } from "@/lib/materiais";
import { bonusLiberado, lerConfigCobranca } from "@/lib/acesso";
import { STATUS_PAGOS } from "@/lib/asaas";

/** O link assinado vale pouco: só o tempo de começar o download. */
const VALIDADE_S = 120;

/**
 * GET /api/materiais/<slug> -> redireciona para o PDF.
 *
 * É aqui que o bônus fica protegido de verdade: a tela de compra esconde o
 * app, mas quem decide se o arquivo sai é o servidor — sessão válida, conta
 * não bloqueada e, com a cobrança ligada, ao menos 1 pagamento feito (no
 * teste grátis a calculadora abre, os PDFs não). O link gerado expira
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
    const [cobranca, { data: r }, { count: pagos }] = await Promise.all([
      lerConfigCobranca(admin),
      admin.from("restaurantes").select("acesso, acesso_ate, bloqueado").eq("id", user.id).maybeSingle(),
      admin
        .from("compras")
        .select("id", { count: "exact", head: true })
        .eq("restaurante_id", user.id)
        .in("status", [...STATUS_PAGOS]),
    ]);
    if (!r || !bonusLiberado(r, cobranca, (pagos ?? 0) > 0)) {
      return NextResponse.json(
        { erro: "Os bônus são liberados no 1º pagamento da assinatura. Durante o teste grátis, use a calculadora à vontade." },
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
