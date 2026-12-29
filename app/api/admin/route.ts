import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { adminDaSessao } from "@/lib/adminSessao";
import { STATUS_PAGOS, ambienteDaChave, limparChaveAsaas, normalizarAmbiente } from "@/lib/asaas";
import { estenderUmMes } from "@/lib/acesso";
import { diasDesdeVisita } from "@/lib/visita";

export async function GET(request: Request) {
  const quem = await adminDaSessao();
  const probe = new URL(request.url).searchParams.get("probe");

  if (!quem) {
    // probe é usado pela sidebar só p/ decidir se mostra o link — não é erro.
    if (probe) return NextResponse.json({ admin: false });
    return NextResponse.json({ admin: false, erro: "Acesso restrito." }, { status: 403 });
  }
  if (probe) return NextResponse.json({ admin: true });

  try {
    const admin = getSupabaseAdmin();
    const [{ data: restaurantes }, { data: fichas }, { data: compras }, { data: extras }] = await Promise.all([
      admin
        .from("restaurantes")
        .select(
          "id, nome, email, telefone, onboarding_ok, bloqueado, acesso, acesso_ate, created_at, ultima_visita, assinatura_status, teste_ate, link_teste, feedback_pendente"
        )
        .order("created_at", { ascending: false }),
      admin.from("fichas_tecnicas").select("restaurante_id"),
      admin.from("compras").select("restaurante_id, status, valor"),
      admin.from("dias_extras").select("restaurante_id, dias, criado_em").eq("situacao", "aplicado").order("criado_em"),
    ]);

    // Dias já dados, para o admin ver antes de dar mais.
    const diasDados = new Map<string, { dias: number; em: string }[]>();
    for (const d of (extras as { restaurante_id: string; dias: number; criado_em: string }[]) ?? []) {
      diasDados.set(d.restaurante_id, [...(diasDados.get(d.restaurante_id) ?? []), { dias: d.dias, em: d.criado_em }]);
    }

    const fichasPorRest = new Map<string, number>();
    for (const f of (fichas as { restaurante_id: string }[]) ?? []) {
      fichasPorRest.set(f.restaurante_id, (fichasPorRest.get(f.restaurante_id) ?? 0) + 1);
    }

    const agora = Date.now();
    const lista = ((restaurantes as AdminRow[]) ?? []).map((r) => ({
      ...r,
      fichas: fichasPorRest.get(r.id) ?? 0,
      dias_dados: diasDados.get(r.id) ?? [],
      // Calculado aqui, com o relógio do servidor, e não na tela.
      assinatura_valida: Boolean(r.acesso_ate) && new Date(r.acesso_ate as string).getTime() > agora,
      dias_sem_visita: diasDesdeVisita(r.ultima_visita, new Date(agora)),
    }));

    const seteDias = corteSeteDias();
    const contadores = {
      total: lista.length,
      ultimos7: lista.filter((r) => r.created_at >= seteDias).length,
      ativos7: lista.filter((r) => r.dias_sem_visita !== null && r.dias_sem_visita < 7).length,
      comFicha: lista.filter((r) => r.fichas > 0).length,
      comTelefone: lista.filter((r) => Boolean(r.telefone)).length,
      concluiramTutorial: lista.filter((r) => r.onboarding_ok).length,
      vendas: ((compras as { status: string }[]) ?? []).filter((c) => STATUS_PAGOS.has(c.status))
        .length,
    };

    // Só diz SE está configurado — nunca devolve valor de segredo.
    const cobranca = {
      chaveAsaas: Boolean(process.env.ASAAS_API_KEY),
      tokenWebhook: Boolean(process.env.ASAAS_WEBHOOK_TOKEN),
      // O mesmo critério do checkout: o prefixo da chave vence o ASAAS_ENV.
      ambiente:
        ambienteDaChave(limparChaveAsaas(process.env.ASAAS_API_KEY ?? "")) ??
        normalizarAmbiente(process.env.ASAAS_ENV),
    };

    return NextResponse.json({ admin: true, restaurantes: lista, contadores, cobranca });
  } catch (e) {
    return NextResponse.json(
      { admin: true, erro: (e as Error).message || "Falha ao ler dados." },
      { status: 500 }
    );
  }
}

/**
 * Ações sobre uma conta:
 *   { restauranteId, bloqueado: boolean }            revogar / restaurar tudo
 *   { restauranteId, acesso: 'liberado'|'pendente' } cortesia sem prazo, ou tirar
 *   { restauranteId, maisUmMes: true }               +1 mês de assinatura (ex.:
 *                                                    pagou por fora do app)
 *
 * Conta com cartão cadastrado: cortesia e "+1 mês" são recusados, porque o
 * Asaas continuaria cobrando. "+ dias" adia a cobrança junto. O bloqueio
 * passa (pode ser urgente), mas avisa que a cobrança continua.
 */
export async function POST(request: Request) {
  const quem = await adminDaSessao();
  if (!quem) return NextResponse.json({ erro: "Acesso restrito." }, { status: 403 });

  const body = (await request.json().catch(() => ({}))) as {
    restauranteId?: string;
    bloqueado?: boolean;
    acesso?: string;
    maisUmMes?: boolean;
  };
  const mudanca: Record<string, unknown> = {};
  if (typeof body.bloqueado === "boolean") mudanca.bloqueado = body.bloqueado;
  if (body.acesso === "liberado" || body.acesso === "pendente") {
    mudanca.acesso = body.acesso;
    if (body.acesso === "liberado") mudanca.acesso_liberado_em = new Date().toISOString();
  }
  if (!body.restauranteId || (Object.keys(mudanca).length === 0 && !body.maisUmMes)) {
    return NextResponse.json({ erro: "Parâmetros inválidos." }, { status: 400 });
  }

  try {
    const admin = getSupabaseAdmin();
    const { data: atual } = await admin
      .from("restaurantes")
      .select("acesso_ate, assinatura_status, asaas_assinatura_id")
      .eq("id", body.restauranteId)
      .maybeSingle();
    const comCartao =
      Boolean(atual?.asaas_assinatura_id) &&
      (atual?.assinatura_status === "teste" || atual?.assinatura_status === "ativa");
    if (comCartao && (body.maisUmMes || body.acesso === "liberado")) {
      return NextResponse.json(
        {
          erro: body.maisUmMes
            ? 'Este cliente tem cartão cadastrado: o mês entraria e a cobrança sairia na data antiga. Use "+ dias", que adia a cobrança junto.'
            : "Este cliente tem cartão cadastrado e continuaria sendo cobrado. A assinatura precisa ser cancelada antes de dar a cortesia.",
        },
        { status: 409 }
      );
    }
    if (body.maisUmMes) {
      mudanca.acesso_ate = estenderUmMes(atual?.acesso_ate ?? null, new Date()).toISOString();
    }
    const { error } = await admin
      .from("restaurantes")
      .update(mudanca)
      .eq("id", body.restauranteId);
    if (error) throw error;
    return NextResponse.json({
      ok: true,
      ...(comCartao && body.bloqueado === true
        ? { aviso: "Conta bloqueada, mas o cartão deste cliente continua sendo cobrado no Asaas. Cancele a assinatura por lá." }
        : {}),
    });
  } catch (e) {
    return NextResponse.json({ erro: (e as Error).message }, { status: 500 });
  }
}

interface AdminRow {
  id: string;
  nome: string;
  email: string | null;
  telefone: string | null;
  onboarding_ok: boolean;
  bloqueado: boolean;
  acesso: string;
  acesso_ate: string | null;
  assinatura_status: string | null;
  teste_ate: string | null;
  created_at: string;
  ultima_visita: string | null;
  link_teste: string | null;
  feedback_pendente: boolean;
}

/** Corte ISO de 7 dias atrás. Sem Date.now() proibido — new Date() é permitido aqui (runtime Node). */
function corteSeteDias(): string {
  const agora = new Date();
  agora.setDate(agora.getDate() - 7);
  return agora.toISOString();
}
