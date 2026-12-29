import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { adminDaSessao } from "@/lib/adminSessao";
import { lerConfigCobranca } from "@/lib/acesso";
import { diasValidos, normalizarCodigo, situacaoDoLink, type LinkTeste } from "@/lib/convite";

const restrito = () => NextResponse.json({ erro: "Acesso restrito." }, { status: 403 });

/** GET -> os links, com quantos cadastros e quantos testes cada um trouxe. */
export async function GET() {
  if (!(await adminDaSessao())) return restrito();
  try {
    const admin = getSupabaseAdmin();
    const [{ data: links, error }, { data: contas, error: e2 }] = await Promise.all([
      admin.from("links_teste").select("*").order("criado_em", { ascending: false }),
      admin.from("restaurantes").select("link_teste, teste_ate").not("link_teste", "is", null),
    ]);
    if (error ?? e2) throw error ?? e2;
    const agora = new Date();
    const lista = ((links ?? []) as LinkTeste[]).map((l) => {
      const dele = ((contas ?? []) as { link_teste: string; teste_ate: string | null }[]).filter(
        (c) => c.link_teste === l.codigo
      );
      const testes = dele.filter((c) => c.teste_ate).length;
      return { ...l, cadastros: dele.length, testes, situacao: situacaoDoLink(l, testes, agora) };
    });
    return NextResponse.json({ links: lista });
  } catch (e) {
    console.error("[admin links]", e);
    return NextResponse.json({ erro: "Falha ao ler os links." }, { status: 500 });
  }
}

/** POST { codigo, nome, dias, limiteUsos?, expiraEm? } -> cria. Código repetido é recusado. */
export async function POST(request: Request) {
  if (!(await adminDaSessao())) return restrito();
  const b = ((await request.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  const codigo = normalizarCodigo(b.codigo);
  const nome = typeof b.nome === "string" ? b.nome.trim().slice(0, 60) : "";
  const dias = diasValidos(b.dias);
  const erro = (m: string) => NextResponse.json({ erro: m }, { status: 400 });
  if (!nome) return erro("Dê um nome ao link.");
  if (!codigo) return erro("Final do link: de 3 a 40 letras sem acento, números ou hífen.");
  if (!dias) return erro("Dias grátis: de 1 a 90.");
  const limite = b.limiteUsos ?? null;
  if (limite !== null && !(typeof limite === "number" && Number.isInteger(limite) && limite > 0)) {
    return erro("Limite de usos: um número maior que zero, ou vazio.");
  }
  let expira: string | null = null;
  if (b.expiraEm) {
    // A data vem como AAAA-MM-DD; vale até o fim daquele dia em São Paulo.
    const d = /^\d{4}-\d{2}-\d{2}$/.test(String(b.expiraEm)) ? new Date(`${b.expiraEm}T23:59:59-03:00`) : null;
    if (!d || Number.isNaN(d.getTime()) || d.getTime() <= Date.now()) return erro("A validade precisa ser uma data futura.");
    expira = d.toISOString();
  }
  try {
    const padrao = (await lerConfigCobranca(getSupabaseAdmin())).diasTeste;
    if (dias > padrao && (limite === null || expira === null)) {
      return erro(`Um link com mais de ${padrao} dias precisa de limite de testes e de validade: quem receber o endereço consegue usar.`);
    }
    const { error } = await getSupabaseAdmin()
      .from("links_teste")
      .insert({ codigo, nome, dias, limite_usos: limite, expira_em: expira });
    if (error?.code === "23505") {
      return NextResponse.json({ erro: "Já existe um link com esse final. Escolha outro." }, { status: 409 });
    }
    if (error) throw error;
    return NextResponse.json({ ok: true, codigo });
  } catch (e) {
    console.error("[admin links] criar:", e);
    return NextResponse.json({ erro: "Falha ao criar o link." }, { status: 500 });
  }
}

/** PATCH { codigo, ativo?, dias? } -> liga/desliga ou muda os dias. Link não é apagado. */
export async function PATCH(request: Request) {
  if (!(await adminDaSessao())) return restrito();
  const b = ((await request.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  const codigo = normalizarCodigo(b.codigo);
  const mudanca: Record<string, unknown> = {};
  if (typeof b.ativo === "boolean") mudanca.ativo = b.ativo;
  if (b.dias !== undefined) {
    const dias = diasValidos(b.dias);
    if (!dias) return NextResponse.json({ erro: "Dias grátis: de 1 a 90." }, { status: 400 });
    mudanca.dias = dias;
  }
  if (!codigo || Object.keys(mudanca).length === 0) {
    return NextResponse.json({ erro: "Parâmetros inválidos." }, { status: 400 });
  }
  const { error } = await getSupabaseAdmin().from("links_teste").update(mudanca).eq("codigo", codigo);
  if (error) {
    console.error("[admin links] mudar:", error);
    return NextResponse.json({ erro: "Falha ao salvar." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
