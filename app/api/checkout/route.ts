import { NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/supabaseServer";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { documentoValido } from "@/lib/format";
import { lerConfigCobranca, precoDe, tipoDaProximaCompra } from "@/lib/acesso";
import {
  criarClienteAsaas,
  criarCobrancaAsaas,
  ErroAsaas,
  STATUS_PAGOS,
  telefoneParaAsaas,
  traduzErroAsaas,
  vencimento,
  type ConfigAsaas,
} from "@/lib/asaas";

/**
 * POST /api/checkout  { documento? }  ->  { invoiceUrl, tipo, valor } | { liberado: true }
 *
 * Cria (ou retoma) a cobrança do próximo mês no Asaas e devolve a página de
 * pagamento hospedada por ele. Cartão, Pix e boleto acontecem lá — nenhum
 * dado de pagamento passa por este app.
 *
 * O PREÇO é decidido aqui, nunca pela tela: quem nunca pagou faz a primeira
 * compra (R$ 49,90); quem já pagou alguma vez renova (R$ 19,90). O CPF/CNPJ
 * só é exigido quando ainda não existe cliente no Asaas.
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
    // Cortesia (sem prazo) não paga nada.
    if (r.acesso === "liberado") return NextResponse.json({ liberado: true });

    const { data: compras } = await admin
      .from("compras")
      .select("status, tipo, valor, invoice_url, criado_em")
      .eq("restaurante_id", user.id)
      .order("criado_em", { ascending: false });
    const lista = (compras ?? []) as {
      status: string;
      tipo: string;
      valor: number;
      invoice_url: string | null;
    }[];

    const tipo = tipoDaProximaCompra(lista.some((c) => STATUS_PAGOS.has(c.status)));
    const valor = precoDe(tipo, cobranca);
    if (!valor) {
      return NextResponse.json(
        { erro: "O preço ainda não foi definido. Avise o suporte." },
        { status: 503 }
      );
    }

    // Já existe cobrança em aberto deste mesmo mês e preço? Retoma — senão
    // cada clique geraria uma cobrança nova no Asaas.
    const aberta = lista.find((c) => c.status === "PENDING" && c.tipo === tipo);
    if (aberta?.invoice_url && Number(aberta.valor) === valor) {
      return NextResponse.json({ invoiceUrl: aberta.invoice_url, tipo, valor });
    }

    let clienteId: string | null = r.asaas_customer_id;
    if (!clienteId) {
      if (!documentoValido(documento)) {
        return NextResponse.json(
          { erro: "Informe um CPF ou CNPJ válido.", campo: "documento" },
          { status: 400 }
        );
      }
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
      valor,
      vencimento: vencimento(new Date(), 3),
      descricao:
        tipo === "primeira"
          ? "Calculadora de CMV Locus — primeiro mês + bônus"
          : "Calculadora de CMV Locus — renovação de 1 mês",
      referencia: user.id,
    });

    const { error: erroCompra } = await admin.from("compras").insert({
      restaurante_id: user.id,
      asaas_payment_id: pagamento.id,
      asaas_customer_id: clienteId,
      valor,
      tipo,
      status: pagamento.status || "PENDING",
      invoice_url: pagamento.invoiceUrl,
    });
    // A cobrança existe no Asaas mesmo se o registro local falhar; o webhook
    // recria a linha. Não bloqueia o pagamento por isso.
    if (erroCompra) console.error("[checkout] falha ao registrar compra:", erroCompra);

    return NextResponse.json({ invoiceUrl: pagamento.invoiceUrl, tipo, valor });
  } catch (e) {
    console.error("[checkout] erro:", e instanceof ErroAsaas ? `${e.status} ${e.message}` : e);
    return NextResponse.json({ erro: traduzErroAsaas(e) }, { status: 502 });
  }
}
