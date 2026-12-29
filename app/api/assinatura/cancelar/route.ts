import { NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/supabaseServer";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { FOLGA_COBRANCA_DIAS } from "@/lib/acesso";
import { cancelarAssinaturaAsaas, ErroAsaas, traduzErroAsaas } from "@/lib/asaas";

/**
 * POST /api/assinatura/cancelar -> encerra a mensalidade no Asaas.
 *
 * Nada mais é cobrado. O acesso continua até o fim do período já pago — ou
 * até o fim dos dias grátis, se o cancelamento for durante o teste. Os
 * dados do lojista ficam salvos. A conta vem da sessão.
 */
export async function POST() {
  const supabase = await getSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ erro: "Entre na sua conta para continuar." }, { status: 401 });

  const apiKey = process.env.ASAAS_API_KEY;
  if (!apiKey) return NextResponse.json({ erro: "Pagamento não configurado. Avise o suporte." }, { status: 503 });

  try {
    const admin = getSupabaseAdmin();
    const { data: r } = await admin
      .from("restaurantes")
      .select("id, asaas_assinatura_id, assinatura_status, teste_ate, acesso_ate")
      .eq("id", user.id)
      .maybeSingle();
    const conta = r as {
      id: string;
      asaas_assinatura_id: string | null;
      assinatura_status: string | null;
      teste_ate: string | null;
      acesso_ate: string | null;
    } | null;

    if (!conta?.asaas_assinatura_id || conta.assinatura_status === "cancelada") {
      return NextResponse.json({ ok: true, ate: conta?.acesso_ate ?? null });
    }

    await cancelarAssinaturaAsaas(
      { apiKey, ambiente: process.env.ASAAS_ENV, url: process.env.ASAAS_API_URL },
      conta.asaas_assinatura_id
    );

    // No teste, a folga de 1 dia (que existe só para esperar a cobrança)
    // não faz mais sentido: o acesso vai até o fim dos dias grátis.
    const mudanca: Record<string, unknown> = { assinatura_status: "cancelada" };
    // Só a folga: quem tem acesso além disso (dias dados pelo painel) fica com ele.
    const sobra = Date.parse(conta.acesso_ate ?? "") - Date.parse(conta.teste_ate ?? "");
    if (conta.assinatura_status === "teste" && sobra > 0 && sobra <= FOLGA_COBRANCA_DIAS * 86_400_000) {
      mudanca.acesso_ate = conta.teste_ate;
    }
    const { error } = await admin.from("restaurantes").update(mudanca).eq("id", conta.id);
    if (error) throw error;

    return NextResponse.json({ ok: true, ate: (mudanca.acesso_ate as string) ?? conta.acesso_ate });
  } catch (e) {
    console.error("[cancelar] erro:", e instanceof ErroAsaas ? `${e.status} ${e.message}` : String(e));
    return NextResponse.json({ erro: traduzErroAsaas(e) }, { status: 502 });
  }
}
