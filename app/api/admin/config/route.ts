import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { adminDaSessao } from "@/lib/adminSessao";
import { MAX_DIAS_TESTE } from "@/lib/acesso";

const objeto = (v: unknown) => typeof v === "object" && v !== null && !Array.isArray(v);
const numero = (min: number, max: number) => (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;

/** O que o painel pode gravar, e em que formato. O resto é recusado. */
const CHAVES: Record<string, (v: unknown) => boolean> = {
  cobranca_ativa: (v) => typeof v === "boolean",
  dias_teste: (v) => Number.isInteger(v) && numero(0, MAX_DIAS_TESTE)(v),
  preco_renovacao: numero(1, 1000),
  meta_lucro_padrao: numero(0, 1000),
  tutorial_videos: objeto,
  taxas_plataformas: objeto,
};

/** Lê todas as chaves de config_app (config é leitura pública, mas centralizamos aqui). */
export async function GET() {
  if (!(await adminDaSessao())) return NextResponse.json({ erro: "Acesso restrito." }, { status: 403 });
  try {
    const admin = getSupabaseAdmin();
    const { data, error } = await admin.from("config_app").select("chave, valor, atualizado");
    if (error) throw error;
    return NextResponse.json({ config: data ?? [] });
  } catch (e) {
    return NextResponse.json({ erro: (e as Error).message }, { status: 500 });
  }
}

/** Grava uma chave (valor é JSON). Escrita só via service role. */
export async function POST(request: Request) {
  if (!(await adminDaSessao())) return NextResponse.json({ erro: "Acesso restrito." }, { status: 403 });

  const body = (await request.json().catch(() => ({}))) as { chave?: string; valor?: unknown };
  if (!body.chave || !Object.hasOwn(CHAVES, body.chave) || !CHAVES[body.chave](body.valor)) {
    return NextResponse.json({ erro: "Configuração ou valor inválido." }, { status: 400 });
  }

  try {
    const admin = getSupabaseAdmin();
    const { error } = await admin
      .from("config_app")
      .upsert(
        { chave: body.chave, valor: body.valor, atualizado: new Date().toISOString() },
        { onConflict: "chave" }
      );
    if (error) throw error;
    // A página de venda é guardada por 1 minuto; refaz já com o valor novo.
    revalidatePath("/");
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ erro: (e as Error).message }, { status: 500 });
  }
}
