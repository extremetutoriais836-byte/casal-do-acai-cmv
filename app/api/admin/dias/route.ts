import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { adminDaSessao } from "@/lib/adminSessao";
import { diasValidos } from "@/lib/convite";
import { adiarAssinatura, datasDaAssinatura, type ConfigAsaas, type DatasAssinatura } from "@/lib/asaas";

export const maxDuration = 300;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Uma concessão que parou no meio pode ser retomada depois deste tempo. */
const RETOMAR_MS = 5 * 60_000;

interface Concessao {
  id: string;
  chave: string;
  dias: number;
  situacao: "pendente" | "aplicado" | "falhou";
  acesso_depois: string | null;
  cobranca_antes: DatasAssinatura | null;
  cobranca_depois: string | null;
  criado_em: string;
}

const erro = (m: string, status: number, extra: object = {}) => NextResponse.json({ erro: m, ...extra }, { status });

/**
 * POST { restauranteId, dias, chave, pedirOpiniao?, motivo? } -> dá dias
 * grátis a UM cliente. Não existe concessão em massa.
 *
 * `chave` nasce na tela, uma por concessão. Repetir a mesma (clique duplo,
 * internet que caiu) devolve o resultado da primeira vez: nunca soma de novo.
 *
 * Quem tem cartão cadastrado já tem cobrança marcada no Asaas. A ordem é:
 * anotar a concessão e as datas de hoje -> adiar no Asaas -> dar os dias. Se o
 * Asaas recusar, nada muda — nunca prometer dias grátis e cobrar no meio.
 */
export async function POST(request: Request) {
  const quem = await adminDaSessao();
  if (!quem) return erro("Acesso restrito.", 403);
  const b = ((await request.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  const dias = diasValidos(b.dias);
  const id = typeof b.restauranteId === "string" ? b.restauranteId : null;
  const chave = typeof b.chave === "string" && UUID.test(b.chave) ? b.chave.toLowerCase() : null;
  const motivo = typeof b.motivo === "string" ? b.motivo.trim().slice(0, 120) || null : null;
  if (!id || !dias) return erro("Escolha de 1 a 90 dias.", 400);
  if (!chave) return erro("Recarregue a página e tente de novo.", 400);

  const admin = getSupabaseAdmin();
  const { data: conta } = await admin
    .from("restaurantes")
    .select("id, acesso, acesso_ate, bloqueado, assinatura_status, asaas_assinatura_id")
    .eq("id", id)
    .maybeSingle();
  if (!conta) return erro("Conta não encontrada.", 404);
  if (conta.bloqueado) return erro("Conta bloqueada. Restaure antes.", 409);
  if (conta.acesso === "liberado") {
    return erro("Esta conta já tem cortesia sem prazo: não há dias a somar.", 409);
  }

  /* ---------- 1. Anota a concessão (ou acha a que já existe) ---------- */
  const { error: e1 } = await admin.from("dias_extras").insert({
    restaurante_id: id,
    dias,
    chave,
    situacao: "pendente",
    pediu_opiniao: b.pedirOpiniao === true,
    motivo,
    concedido_por: quem.id,
    acesso_antes: conta.acesso_ate,
  });
  if (e1 && e1.code !== "23505") {
    console.error("[admin dias] anotar:", e1);
    return erro("Falha ao gravar. Nada mudou; tente de novo.", 500);
  }
  const { data: linha } = await admin.from("dias_extras").select("*").eq("chave", chave).maybeSingle();
  const concessao = linha as Concessao | null;
  if (!concessao) {
    const { data: outra } = await admin
      .from("dias_extras")
      .select("chave, dias")
      .eq("restaurante_id", id)
      .eq("situacao", "pendente")
      .maybeSingle();
    return erro(
      `Há uma concessão de ${outra?.dias ?? "alguns"} dias que não terminou nesta conta. Clique de novo para concluir essa antes de dar outros dias.`,
      409,
      outra ? { pendente: outra } : {}
    );
  }
  if (concessao.situacao === "aplicado") {
    return NextResponse.json({
      ok: true,
      repetido: true,
      acessoAte: concessao.acesso_depois,
      novaCobranca: concessao.cobranca_depois,
    });
  }
  if (concessao.situacao === "falhou") return erro("Esta tentativa não deu certo. Feche a janela e comece outra.", 409);
  if (e1 && Date.now() - Date.parse(concessao.criado_em) < RETOMAR_MS) {
    return erro("Esta concessão ainda está em andamento. Espere 5 minutos e clique de novo: os dias não são dados em dobro.", 409);
  }

  /* ---------- 2. Adia a cobrança no Asaas, se houver cartão ----------- */
  let novaCobranca: string | null = null;
  const comCartao =
    Boolean(conta.asaas_assinatura_id) &&
    (conta.assinatura_status === "teste" || conta.assinatura_status === "ativa");
  if (comCartao) {
    const falhou = () => admin.from("dias_extras").update({ situacao: "falhou" }).eq("chave", chave);
    const apiKey = process.env.ASAAS_API_KEY;
    if (!apiKey) {
      await falhou();
      return erro("Asaas não configurado.", 503);
    }
    const cfg: ConfigAsaas = { apiKey, ambiente: process.env.ASAAS_ENV, url: process.env.ASAAS_API_URL };
    try {
      let antes = concessao.cobranca_antes;
      if (!antes) {
        antes = await datasDaAssinatura(cfg, conta.asaas_assinatura_id);
        const { error } = await admin.from("dias_extras").update({ cobranca_antes: antes }).eq("chave", chave);
        if (error) throw error;
      }
      novaCobranca = await adiarAssinatura(cfg, conta.asaas_assinatura_id, concessao.dias, antes);
    } catch (e) {
      const motivoErro = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
      console.error("[admin dias] adiar cobrança:", motivoErro);
      if (e instanceof Error && e.name === "TimeoutError") {
        // Sem resposta não é "não". Fica pendente: a retomada confere as datas.
        return erro("O Asaas não respondeu. Espere 5 minutos e clique de novo: o app confere as datas e não soma em dobro.", 504);
      }
      await falhou();
      return erro(`Não consegui adiar a cobrança no Asaas, então não dei os dias. ${motivoErro}`, 502);
    }
  }

  /* ---------- 3. Dá os dias e fecha a concessão, num passo só --------- */
  const { data: acessoAte, error: e3 } = await admin.rpc("aplicar_dias", {
    p_chave: chave,
    p_cobranca_depois: novaCobranca,
  });
  if (e3) {
    console.error("[admin dias] aplicar:", e3);
    return erro(
      novaCobranca
        ? `A cobrança já passou para ${novaCobranca.split("-").reverse().join("/")}, mas os dias não entraram no app. Espere 5 minutos e clique de novo para concluir.`
        : "Falha ao gravar. Espere 5 minutos e clique de novo: os dias não são dados em dobro.",
      500
    );
  }
  return NextResponse.json({ ok: true, acessoAte, novaCobranca });
}
