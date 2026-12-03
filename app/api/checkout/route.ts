import { NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/supabaseServer";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { documentoValido } from "@/lib/format";
import { lerConfigCobranca } from "@/lib/acesso";
import {
  criarClienteAsaas,
  criarCobrancaAsaas,
  ErroAsaas,
  telefoneParaAsaas,
  traduzErroAsaas,
  vencimento,
  type ConfigAsaas,
} from "@/lib/asaas";

/**
 * POST /api/checkout  { documento }  ->  { invoiceUrl } | { liberado: true }
 *
 * Cria (ou retoma) a cobrança do acesso no Asaas e devolve a página de
 * pagamento hospedada por ele. Cartão, Pix e boleto acontecem lá — nenhum
 * dado de pagamento passa por este app.
 *
 * A conta vem da SESSÃO (cookies), nunca do corpo da requisição: o id vai
 * como externalReference da cobrança, e é por ele que o webhook libera.
 */
export async function POST(request: Request) {
  const supabase = await getSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ erro: "Entre na sua conta para continuar." }, { status: 401 });

  const corpo = (await request.json().catch(() => ({}))) as { documento?: string };
  const documento = String(corpo.documento ?? "");
  if (!documentoValido(documento)) {
    return NextResponse.json({ erro: "CPF ou CNPJ inválido. Confira os números." }, { status: 400 });
  }

  const apiKey = process.env.ASAAS_API_KEY;
  if (!apiKey) {
    console.error("[checkout] ASAAS_API_KEY ausente");
    return NextResponse.json(
      { erro: "O pagamento ainda não está configurado. Avise o suporte." },
      { status: 503 }
    );
  }
  const cfg: ConfigAsaas = {
    apiKey,
    ambiente: process.env.ASAAS_ENV,
    url: process.env.ASAAS_API_URL,
  };

  try {
    const admin = getSupabaseAdmin();
    const cobranca = await lerConfigCobranca(admin);
    if (!cobranca.preco) {
      return NextResponse.json(
        { erro: "O preço do acesso ainda não foi definido. Avise o suporte." },
        { status: 503 }
      );
    }

    const { data: r, error } = await admin
      .from("restaurantes")
      .select("id, nome, nome_loja, email, telefone, acesso, asaas_customer_id")
      .eq("id", user.id)
      .single();
    if (error || !r) {
      return NextResponse.json(
        { erro: "Sua conta ainda não terminou de ser criada. Recarregue a página." },
        { status: 409 }
      );
    }
    if (r.acesso === "liberado") return NextResponse.json({ liberado: true });

    // Já existe cobrança em aberto com o mesmo preço? Retoma — senão cada
    // clique geraria uma cobrança nova no Asaas.
    const { data: abertas } = await admin
      .from("compras")
      .select("invoice_url, valor")
      .eq("restaurante_id", user.id)
      .eq("status", "PENDING")
      .order("criado_em", { ascending: false })
      .limit(1);
    const aberta = abertas?.[0];
    if (aberta?.invoice_url && Number(aberta.valor) === cobranca.preco) {
      return NextResponse.json({ invoiceUrl: aberta.invoice_url });
    }

    let clienteId: string | null = r.asaas_customer_id;
    if (!clienteId) {
      const cliente = await criarClienteAsaas(cfg, {
        nome: r.nome_loja || r.nome || user.email || "Cliente",
        email: r.email ?? user.email ?? null,
        documento,
        telefone: telefoneParaAsaas(r.telefone),
        referencia: user.id,
      });
      clienteId = cliente.id;
      await admin.from("restaurantes").update({ asaas_customer_id: clienteId }).eq("id", user.id);
    }

    const pagamento = await criarCobrancaAsaas(cfg, {
      clienteId,
      valor: cobranca.preco,
      vencimento: vencimento(new Date(), 3),
      descricao: "Calculadora de CMV Locus — acesso vitalício + bônus",
      referencia: user.id,
    });

    const { error: erroCompra } = await admin.from("compras").insert({
      restaurante_id: user.id,
      asaas_payment_id: pagamento.id,
      asaas_customer_id: clienteId,
      valor: cobranca.preco,
      status: pagamento.status || "PENDING",
      invoice_url: pagamento.invoiceUrl,
    });
    // A cobrança existe no Asaas mesmo se o registro local falhar; o webhook
    // recria a linha. Não bloqueia o pagamento por isso.
    if (erroCompra) console.error("[checkout] falha ao registrar compra:", erroCompra);

    return NextResponse.json({ invoiceUrl: pagamento.invoiceUrl });
  } catch (e) {
    console.error("[checkout] erro:", e instanceof ErroAsaas ? `${e.status} ${e.message}` : e);
    return NextResponse.json({ erro: traduzErroAsaas(e) }, { status: 502 });
  }
}
