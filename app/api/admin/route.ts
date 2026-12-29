import { NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/supabaseServer";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { isAdminEmail } from "@/lib/admin";
import { STATUS_PAGOS, ambienteDaChave, limparChaveAsaas, normalizarAmbiente } from "@/lib/asaas";
import { estenderUmMes } from "@/lib/acesso";
import { diasDesdeVisita } from "@/lib/visita";
import { alertasPorConta } from "@/lib/alertasPorConta";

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
    const [{ data: restaurantes }, { data: fichas }, { data: compras }, alertas] = await Promise.all([
      admin
        .from("restaurantes")
        .select(
          "id, nome, email, telefone, onboarding_ok, bloqueado, acesso, acesso_ate, created_at, ultima_visita, assinatura_status, teste_ate"
        )
        .order("created_at", { ascending: false }),
      admin.from("fichas_tecnicas").select("restaurante_id"),
      admin.from("compras").select("restaurante_id, status, valor"),
      // Só a contagem: a Locus vê quem precisa de ajuda, sem editar por ele.
      alertasPorConta(admin).catch((e) => {
        console.error("[admin] alertas do cadastro:", e);
        return null;
      }),
    ]);

    const fichasPorRest = new Map<string, number>();
    for (const f of (fichas as { restaurante_id: string }[]) ?? []) {
      fichasPorRest.set(f.restaurante_id, (fichasPorRest.get(f.restaurante_id) ?? 0) + 1);
    }

    const agora = Date.now();
    const lista = ((restaurantes as AdminRow[]) ?? []).map((r) => ({
      ...r,
      fichas: fichasPorRest.get(r.id) ?? 0,
      alertas: alertas ? (alertas.get(r.id) ?? 0) : null,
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
 */
export async function POST(request: Request) {
  const email = await emailAdmin();
  if (!email) return NextResponse.json({ erro: "Acesso restrito." }, { status: 403 });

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
    if (body.maisUmMes) {
      const { data: atual } = await admin
        .from("restaurantes")
        .select("acesso_ate")
        .eq("id", body.restauranteId)
        .maybeSingle();
      mudanca.acesso_ate = estenderUmMes(atual?.acesso_ate ?? null, new Date()).toISOString();
    }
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
  acesso_ate: string | null;
  assinatura_status: string | null;
  teste_ate: string | null;
  created_at: string;
  ultima_visita: string | null;
}

/** Corte ISO de 7 dias atrás. Sem Date.now() proibido — new Date() é permitido aqui (runtime Node). */
function corteSeteDias(): string {
  const agora = new Date();
  agora.setDate(agora.getDate() - 7);
  return agora.toISOString();
}
