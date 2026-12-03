import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { decidirAcao, interpretarEvento, STATUS_PAGOS, tokenConfere } from "@/lib/asaas";

/**
 * POST /api/webhooks/asaas — o Asaas avisa aqui quando uma cobrança muda.
 *
 * Configure no painel do Asaas (Integrações > Webhooks): esta URL, o mesmo
 * token de ASAAS_WEBHOOK_TOKEN, e os eventos de cobrança.
 *
 * Regras:
 *   - Sem o token certo no cabeçalho `asaas-access-token`: 401, nada muda.
 *   - Evento autêntico mas irrelevante: 200 (resposta diferente de 200 faz
 *     o Asaas tentar de novo e, depois de várias falhas, pausar a fila).
 *   - Falha do banco: 500, para o Asaas reenviar. O processamento é
 *     idempotente e o evento só é marcado como visto no FIM — um reenvio
 *     refaz o trabalho em vez de ser descartado como duplicado.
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

  const ev = interpretarEvento(await request.json().catch(() => null));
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

    const acao = decidirAcao(atual?.status ?? null, ev);
    // Evento atrasado não rebaixa uma cobrança já estornada.
    const estornada = atual?.status === "REFUNDED" && acao !== "revogar";
    const novoStatus = estornada ? "REFUNDED" : ev.status || atual?.status || "PENDING";

    if (restauranteId) {
      const { error } = await admin.from("compras").upsert(
        {
          restaurante_id: restauranteId,
          asaas_payment_id: ev.pagamentoId,
          asaas_customer_id: ev.clienteId,
          valor: ev.valor,
          status: novoStatus,
          invoice_url: ev.invoiceUrl,
          atualizado_em: new Date().toISOString(),
        },
        { onConflict: "asaas_payment_id" }
      );
      if (error) throw error;

      if (acao === "liberar") {
        const { error: e2 } = await admin
          .from("restaurantes")
          .update({ acesso: "liberado", acesso_liberado_em: new Date().toISOString() })
          .eq("id", restauranteId)
          .eq("acesso", "pendente");
        if (e2) throw e2;
      }

      if (acao === "revogar") {
        // Só revoga se não houver OUTRA cobrança paga da mesma conta.
        const { data: outras } = await admin
          .from("compras")
          .select("status")
          .eq("restaurante_id", restauranteId)
          .neq("asaas_payment_id", ev.pagamentoId);
        const aindaPaga = ((outras ?? []) as { status: string }[]).some((o) => STATUS_PAGOS.has(o.status));
        if (!aindaPaga) {
          const { error: e3 } = await admin
            .from("restaurantes")
            .update({ acesso: "pendente" })
            .eq("id", restauranteId);
          if (e3) throw e3;
        }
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
