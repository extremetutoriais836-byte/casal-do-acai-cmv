import { NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/supabaseServer";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { isAdminEmail } from "@/lib/admin";
import { STATUS_PAGOS } from "@/lib/asaas";

/** Confere a sessão e devolve o e-mail se for admin (senão null). */
async function emailAdmin(): Promise<string | null> {
  const supabase = await getSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const email = user?.email ?? null;
  return isAdminEmail(email) ? email : null;
}

export async function GET(request: Request) {
  const email = await emailAdmin();
  const probe = new URL(request.url).searchParams.get("probe");

  if (!email) {
    // probe é usado pela sidebar só p/ decidir se mostra o link — não é erro.
    if (probe) return NextResponse.json({ admin: false });
    return NextResponse.json({ admin: false, erro: "Acesso restrito." }, { status: 403 });
  }
  if (probe) return NextResponse.json({ admin: true });

  try {
    const admin = getSupabaseAdmin();
    const [{ data: restaurantes }, { data: fichas }, { data: compras }] = await Promise.all([
      admin
        .from("restaurantes")
        .select("id, nome, email, telefone, onboarding_ok, bloqueado, acesso, created_at")
        .order("created_at", { ascending: false }),
      admin.from("fichas_tecnicas").select("restaurante_id"),
      admin.from("compras").select("restaurante_id, status, valor"),
    ]);

    const fichasPorRest = new Map<string, number>();
    for (const f of (fichas as { restaurante_id: string }[]) ?? []) {
      fichasPorRest.set(f.restaurante_id, (fichasPorRest.get(f.restaurante_id) ?? 0) + 1);
    }

    const lista = ((restaurantes as AdminRow[]) ?? []).map((r) => ({
      ...r,
      fichas: fichasPorRest.get(r.id) ?? 0,
    }));

    const seteDias = corteSeteDias();
    const contadores = {
      total: lista.length,
      ultimos7: lista.filter((r) => r.created_at >= seteDias).length,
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
      ambiente: process.env.ASAAS_ENV === "production" ? "production" : "sandbox",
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
 *   { restauranteId, bloqueado: boolean }         revogar / restaurar tudo
 *   { restauranteId, acesso: 'liberado'|'pendente' } liberar à mão (ex.: pagou
 *                                                  por fora do app) ou tirar
 */
export async function POST(request: Request) {
  const email = await emailAdmin();
  if (!email) return NextResponse.json({ erro: "Acesso restrito." }, { status: 403 });

  const body = (await request.json().catch(() => ({}))) as {
    restauranteId?: string;
    bloqueado?: boolean;
    acesso?: string;
  };
  const mudanca: Record<string, unknown> = {};
  if (typeof body.bloqueado === "boolean") mudanca.bloqueado = body.bloqueado;
  if (body.acesso === "liberado" || body.acesso === "pendente") {
    mudanca.acesso = body.acesso;
    if (body.acesso === "liberado") mudanca.acesso_liberado_em = new Date().toISOString();
  }
  if (!body.restauranteId || Object.keys(mudanca).length === 0) {
    return NextResponse.json({ erro: "Parâmetros inválidos." }, { status: 400 });
  }

  try {
    const admin = getSupabaseAdmin();
    const { error } = await admin
      .from("restaurantes")
      .update(mudanca)
      .eq("id", body.restauranteId);
    if (error) throw error;
    return NextResponse.json({ ok: true });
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
  created_at: string;
}

/** Corte ISO de 7 dias atrás. Sem Date.now() proibido — new Date() é permitido aqui (runtime Node). */
function corteSeteDias(): string {
  const agora = new Date();
  agora.setDate(agora.getDate() - 7);
  return agora.toISOString();
}
