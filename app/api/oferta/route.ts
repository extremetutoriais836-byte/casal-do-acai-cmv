import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { lerConfigCobranca } from "@/lib/acesso";
import { diasDoLink, normalizarCodigo } from "@/lib/convite";

/**
 * GET /api/oferta[?convite=codigo] -> { ativa, dias, mensalidade, convite }
 *
 * A oferta do momento, em um lugar só: o cadastro, o app e o site da Locus
 * (outro domínio, por isso o CORS aberto) leem daqui. Só dado público.
 *   convite: null (sem código) | { valido }
 */
export async function GET(request: Request) {
  const bruto = new URL(request.url).searchParams.get("convite");
  const cabecalhos = {
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": bruto ? "no-store" : "public, max-age=0, s-maxage=60",
  };
  try {
    const admin = getSupabaseAdmin();
    const cobranca = await lerConfigCobranca(admin);
    const doLink = bruto ? await diasDoLink(admin, normalizarCodigo(bruto)) : null;
    return NextResponse.json(
      {
        ativa: cobranca.ativa,
        dias: doLink ?? cobranca.diasTeste,
        mensalidade: cobranca.precoRenovacao,
        convite: bruto ? { valido: doLink !== null } : null,
      },
      { headers: cabecalhos }
    );
  } catch (e) {
    console.error("[oferta]", e);
    return NextResponse.json({ erro: "indisponível" }, { status: 503, headers: { ...cabecalhos, "Cache-Control": "no-store" } });
  }
}
