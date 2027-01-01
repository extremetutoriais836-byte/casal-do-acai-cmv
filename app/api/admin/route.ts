import { NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/supabaseServer";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { isAdminEmail } from "@/lib/admin";
import { STATUS_PAGOS, ambienteDaChave, limparChaveAsaas, normalizarAmbiente } from "@/lib/asaas";
import { estenderUmMes } from "@/lib/acesso";
import { diasDesdeVisita, textoUltimaVisita } from "@/lib/visita";
import { getConfigApp } from "@/lib/config";
import { DIAS_LEMBRETE, etapaParada, ordenarParadas } from "@/lib/lembrete";
import { lojasComRecusa, type Recusa } from "@/lib/recusas";
import { situacaoPorConta, type SituacaoConta } from "@/lib/situacaoPorConta";

/** Confere a sessão e devolve o usuário se for admin (senão null). */
async function usuarioAdmin(): Promise<{ id: string } | null> {
  const supabase = await getSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user && isAdminEmail(user.email) ? { id: user.id } : null;
}

export async function GET(request: Request) {
  const quem = await usuarioAdmin();
  const probe = new URL(request.url).searchParams.get("probe");

  if (!quem) {
    // probe é usado pela sidebar só p/ decidir se mostra o link — não é erro.
    if (probe) return NextResponse.json({ admin: false });
    return NextResponse.json({ admin: false, erro: "Acesso restrito." }, { status: 403 });
  }
  if (probe) return NextResponse.json({ admin: true });

  try {
    const admin = getSupabaseAdmin();
    const [{ data: restaurantes }, { data: fichas }, { data: compras }, config, recusasLidas] = await Promise.all([
      admin
        .from("restaurantes")
        .select(
          "id, nome, email, telefone, onboarding_ok, bloqueado, acesso, acesso_ate, created_at, ultima_visita, assinatura_status, teste_ate, " +
            "itens_cardapio, insumos_concluidos_em, copos_mes, nicho, cartao_tentativas, cartao_tentativa_em"
        )
        .order("created_at", { ascending: false }),
      admin.from("fichas_tecnicas").select("restaurante_id"),
      admin.from("compras").select("restaurante_id, status, valor"),
      getConfigApp(admin),
      admin
        .from("recusas_cartao")
        .select("restaurante_id, status, codigo, motivo, criado_em")
        .order("criado_em", { ascending: false })
        .limit(500),
    ]);
    const lojas = (restaurantes as unknown as AdminRow[]) ?? [];
    // Só a contagem: a Locus vê quem precisa de ajuda, sem editar por ele.
    const situacao = await situacaoPorConta(admin, config, lojas).catch((e) => {
      console.error("[admin] situação das contas:", e);
      return null;
    });

    const fichasPorRest = new Map<string, number>();
    for (const f of (fichas as { restaurante_id: string }[]) ?? []) {
      fichasPorRest.set(f.restaurante_id, (fichasPorRest.get(f.restaurante_id) ?? 0) + 1);
    }

    const agora = Date.now();
    const lista = lojas.map((r) => ({
      ...r,
      fichas: fichasPorRest.get(r.id) ?? 0,
      alertas: situacao ? (situacao.get(r.id)?.alertas ?? 0) : null,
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

    const parados = situacao
      ? await quemParou(admin, lojas, situacao, config, new Date(agora)).catch((e) => {
          console.error("[admin] quem parou:", e);
          return null;
        })
      : null;

    if (recusasLidas.error) console.error("[admin] recusas:", recusasLidas.error.message);
    const recusas = recusasLidas.error
      ? null
      : lojasComRecusa(lojas, (recusasLidas.data ?? []) as (Recusa & { restaurante_id: string; criado_em: string })[]);

    return NextResponse.json({ admin: true, restaurantes: lista, contadores, cobranca, parados, recusas });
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
 *   { restauranteId, chamada: true }                 anota quem abriu o WhatsApp
 *                                                    desta loja, e quando
 */
export async function POST(request: Request) {
  const quem = await usuarioAdmin();
  if (!quem) return NextResponse.json({ erro: "Acesso restrito." }, { status: 403 });

  const body = (await request.json().catch(() => ({}))) as {
    restauranteId?: string;
    bloqueado?: boolean;
    acesso?: string;
    maisUmMes?: boolean;
    chamada?: boolean;
  };
  if (body.restauranteId && body.chamada === true) {
    const { error } = await getSupabaseAdmin()
      .from("contatos_cs")
      .insert({ restaurante_id: body.restauranteId, por: quem.id, motivo: "chamada" });
    if (error) {
      console.error("[admin] chamada:", error);
      return NextResponse.json({ erro: "Não anotou a chamada." }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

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

/** "Quem parou no meio": 2 dias ou mais e alguma etapa por terminar. */
async function quemParou(
  admin: ReturnType<typeof getSupabaseAdmin>,
  lojas: AdminRow[],
  situacao: Map<string, SituacaoConta>,
  config: Awaited<ReturnType<typeof getConfigApp>>,
  agora: Date
) {
  const { data, error } = await admin
    .from("contatos_cs")
    .select("restaurante_id, por, motivo, criado_em")
    .order("criado_em", { ascending: false })
    .limit(1000);
  if (error) throw error;
  const contatos = (data ?? []) as { restaurante_id: string; por: string; motivo: string; criado_em: string }[];
  const ultimo = (loja: string, motivo: string) => contatos.find((c) => c.restaurante_id === loja && c.motivo === motivo);

  // Quem chamou aparece pelo começo do e-mail; só admins veem este painel.
  const autores = [...new Set(contatos.filter((c) => c.motivo === "chamada").map((c) => c.por))];
  const nomes = new Map(
    await Promise.all(
      autores.map(async (id): Promise<[string, string]> => {
        const { data } = await admin.auth.admin.getUserById(id);
        return [id, data.user?.email?.split("@")[0] ?? "equipe"];
      })
    )
  );

  return ordenarParadas(
    lojas.flatMap((r) => {
      const s = situacao.get(r.id);
      const dias = diasDesdeVisita(r.created_at, agora) ?? 0;
      const etapa = s && etapaParada({ ...r, ...s }, config, agora);
      const ajuda = ultimo(r.id, "pediu_ajuda");
      const chamada = ultimo(r.id, "chamada");
      const pediuAjudaEm = ajuda && (!chamada || ajuda.criado_em > chamada.criado_em) ? ajuda.criado_em : null;
      if (!s || r.bloqueado || (!pediuAjudaEm && (!etapa || dias < DIAS_LEMBRETE[0]))) return [];
      return [
        {
          id: r.id,
          nome: r.nome,
          telefone: r.telefone,
          nicho: r.nicho,
          etapa: etapa ?? ("copos" as const),
          dias,
          insumos: s.insumos,
          montados: s.montados,
          total: s.total,
          declarou: r.itens_cardapio !== null,
          pediuAjudaEm,
          chamada: chamada ? { em: chamada.criado_em, por: nomes.get(chamada.por) ?? "equipe" } : null,
          ultimaVisita: textoUltimaVisita(r.ultima_visita, diasDesdeVisita(r.ultima_visita, agora)),
        },
      ];
    })
  );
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
  itens_cardapio: number | null;
  insumos_concluidos_em: string | null;
  copos_mes: number | null;
  nicho: string | null;
  cartao_tentativas: number | null;
  cartao_tentativa_em: string | null;
}

/** Corte ISO de 7 dias atrás. Sem Date.now() proibido — new Date() é permitido aqui (runtime Node). */
function corteSeteDias(): string {
  const agora = new Date();
  agora.setDate(agora.getDate() - 7);
  return agora.toISOString();
}
