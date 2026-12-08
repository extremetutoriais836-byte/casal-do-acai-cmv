import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import {
  decidirAcao,
  interpretarEvento,
  interpretarEventoAssinatura,
  STATUS_PAGOS,
  tokenConfere,
} from "@/lib/asaas";
import { estenderUmMes, reduzirUmMes } from "@/lib/acesso";

/**
 * POST /api/webhooks/asaas — o Asaas avisa aqui quando uma cobrança muda.
 *
 * Configure no painel do Asaas (Integrações > Webhooks): esta URL, o mesmo
 * token de ASAAS_WEBHOOK_TOKEN, e os eventos de cobrança.
 *
 * Assinatura mensal: cada pagamento confirmado soma 1 mês à validade
 * (`acesso_ate`) — uma vez só por pagamento, mesmo que o Asaas avise duas
 * vezes (confirmado e recebido). Estorno tira o mês de volta.
 *
 * Regras:
 *   - Sem o token certo no cabeçalho `asaas-access-token`: 401, nada muda.
 *   - Evento autêntico mas irrelevante: 200 (resposta diferente de 200 faz
 *     o Asaas tentar de novo e, depois de várias falhas, pausar a fila).
 *   - Falha do banco: 500, para o Asaas reenviar. O processamento é
 *     idempotente e o evento só é marcado como visto no FIM — um reenvio
 *     refaz o trabalho em vez de ser descartado como duplicado.
 *
 * Mensalidade no cartão: as cobranças que a assinatura gera chegam aqui
 * como qualquer outra; a conta é achada pela referência, pela assinatura
 * (payment.subscription) ou pelo cliente do Asaas. A 1ª mensalidade paga
 * tira a conta do "teste". Assinatura apagada/desativada no Asaas (até à
 * mão, pelo painel) vira "cancelada" aqui.
 *
 * O proxy.ts não intercepta /api, então a rota responde sem sessão.
 */
export async function POST(request: Request) {
  const esperado = process.env.ASAAS_WEBHOOK_TOKEN;
  if (!esperado) {
    console.error("[webhook asaas] ASAAS_WEBHOOK_TOKEN ausente");
    return NextResponse.json({ erro: "não configurado" }, { status: 503 });
  }
  if (!tokenConfere(request.headers.get("asaas-access-token"), esperado)) {
    return NextResponse.json({ erro: "não autorizado" }, { status: 401 });
  }

  const corpo = await request.json().catch(() => null);

  const evAssinatura = interpretarEventoAssinatura(corpo);
  if (evAssinatura) {
    if (!evAssinatura.encerrada) return NextResponse.json({ ignorado: true });
    try {
      const admin = getSupabaseAdmin();
      const { error } = await admin
        .from("restaurantes")
        .update({ assinatura_status: "cancelada" })
        .eq("asaas_assinatura_id", evAssinatura.assinaturaId)
        .neq("assinatura_status", "cancelada");
      if (error) throw error;
      return NextResponse.json({ ok: true, assinatura: "cancelada" });
    } catch (e) {
      console.error("[webhook asaas] assinatura:", e);
      return NextResponse.json({ erro: "falha temporária" }, { status: 500 });
    }
  }

  const ev = interpretarEvento(corpo);
  if (!ev) return NextResponse.json({ ignorado: true });

  try {
    const admin = getSupabaseAdmin();

    const { data: visto } = await admin
      .from("eventos_webhook")
      .select("event_id")
      .eq("event_id", ev.eventId)
      .maybeSingle();
    if (visto) return NextResponse.json({ duplicado: true });

    // Situação atual da cobrança, e de quem ela é.
    const { data: atual } = await admin
      .from("compras")
      .select("restaurante_id, status")
      .eq("asaas_payment_id", ev.pagamentoId)
      .maybeSingle();

    // A conta vem da compra registrada no checkout; na falta dela, da
    // referência que o próprio checkout pôs na cobrança.
    let restauranteId: string | null = atual?.restaurante_id ?? null;
    if (!restauranteId && ev.restauranteId) {
      const { data: existe } = await admin
        .from("restaurantes")
        .select("id")
        .eq("id", ev.restauranteId)
        .maybeSingle();
      restauranteId = existe?.id ?? null;
    }
    // Mensalidade gerada pela assinatura: acha a conta pela assinatura e,
    // por último, pelo cliente do Asaas.
    if (!restauranteId && ev.assinaturaId) {
      const { data: dono } = await admin
        .from("restaurantes")
        .select("id")
        .eq("asaas_assinatura_id", ev.assinaturaId)
        .maybeSingle();
      restauranteId = dono?.id ?? null;
    }
    if (!restauranteId && ev.clienteId) {
      const { data: dono } = await admin
        .from("restaurantes")
        .select("id")
        .eq("asaas_customer_id", ev.clienteId)
        .maybeSingle();
      restauranteId = dono?.id ?? null;
    }

    const acao = decidirAcao(atual?.status ?? null, ev);
    // Evento atrasado não rebaixa uma cobrança já estornada.
    const estornada = atual?.status === "REFUNDED" && acao !== "revogar";
    const novoStatus = estornada ? "REFUNDED" : ev.status || atual?.status || "PENDING";

    if (restauranteId) {
      const linha: Record<string, unknown> = {
        restaurante_id: restauranteId,
        asaas_payment_id: ev.pagamentoId,
        asaas_customer_id: ev.clienteId,
        valor: ev.valor,
        status: novoStatus,
        invoice_url: ev.invoiceUrl,
        atualizado_em: new Date().toISOString(),
      };
      // Cobrança nova (ex.: mensalidade criada pela assinatura): é a
      // primeira se a conta nunca pagou nada; senão, renovação. Linha que
      // já existe mantém o tipo que tinha.
      if (!atual) {
        const { count } = await admin
          .from("compras")
          .select("id", { count: "exact", head: true })
          .eq("restaurante_id", restauranteId)
          .in("status", [...STATUS_PAGOS]);
        linha.tipo = (count ?? 0) > 0 ? "renovacao" : "primeira";
      }
      const { error } = await admin.from("compras").upsert(linha, { onConflict: "asaas_payment_id" });
      if (error) throw error;

      if (acao === "liberar" || acao === "revogar") {
        const { data: conta, error: e2 } = await admin
          .from("restaurantes")
          .select("acesso_ate, assinatura_status")
          .eq("id", restauranteId)
          .maybeSingle();
        if (e2) throw e2;
        const agora = new Date();
        const nova =
          acao === "liberar"
            ? estenderUmMes(conta?.acesso_ate ?? null, agora)
            : reduzirUmMes(conta?.acesso_ate ?? null, agora);
        const mudanca: Record<string, unknown> = { acesso_ate: nova.toISOString() };
        if (acao === "liberar") mudanca.acesso_liberado_em = agora.toISOString();
        // 1ª mensalidade paga: acabou o teste, a assinatura está valendo.
        if (acao === "liberar" && ev.assinaturaId && conta?.assinatura_status === "teste") {
          mudanca.assinatura_status = "ativa";
        }
        const { error: e3 } = await admin.from("restaurantes").update(mudanca).eq("id", restauranteId);
        if (e3) throw e3;
      }
    } else {
      // Cobrança que não nasceu no app (ex.: link avulso). Fica no log;
      // o admin libera à mão pelo painel, se for o caso.
      console.warn(`[webhook asaas] ${ev.evento} ${ev.pagamentoId} sem conta associada`);
    }

    await admin.from("eventos_webhook").insert({ event_id: ev.eventId });
    return NextResponse.json({ ok: true, acao });
  } catch (e) {
    console.error("[webhook asaas] falha:", e);
    return NextResponse.json({ erro: "falha temporária" }, { status: 500 });
  }
}
