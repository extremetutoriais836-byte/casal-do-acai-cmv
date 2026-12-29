import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { interpretarEvento, interpretarEventoAssinatura, tokenConfere } from "@/lib/asaas";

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
 *   - Falha do banco: 500, para o Asaas reenviar. Registrar a cobrança,
 *     estender o acesso e marcar o evento acontecem juntos ou não acontecem.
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
    // Tudo num passo só, no banco: ou registra e estende, ou nada acontece e
    // o reenvio do Asaas refaz. Ver schema_cobranca_atomica.sql.
    const { data, error } = await getSupabaseAdmin().rpc("registrar_pagamento", {
      p_evento: ev.eventId,
      p_pagamento: ev.pagamentoId,
      p_conta: ev.restauranteId,
      p_assinatura: ev.assinaturaId,
      p_cliente: ev.clienteId,
      p_status: ev.status,
      p_valor: ev.valor,
      p_fatura: ev.invoiceUrl,
      p_acao: ev.acao,
    });
    if (error) throw error;
    const r = data as { resultado: "ok" | "duplicado" | "sem_conta"; acao?: string };
    if (r.resultado === "duplicado") return NextResponse.json({ duplicado: true });
    if (r.resultado === "sem_conta") {
      // Cobrança que não nasceu no app (a conta do Asaas é usada para outras
      // coisas). Fica no log; o admin libera à mão, se for o caso.
      console.warn(`[webhook asaas] ${ev.evento} ${ev.pagamentoId} sem conta associada`);
    }
    return NextResponse.json({ ok: true, acao: r.acao ?? null });
  } catch (e) {
    console.error("[webhook asaas] falha:", e);
    return NextResponse.json({ erro: "falha temporária" }, { status: 500 });
  }
}
