import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/supabaseServer";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { anotarRecusa } from "@/lib/recusas";
import { documentoValido } from "@/lib/format";
import {
  lerConfigCobranca,
  podeUsarTeste,
  prazosDoTeste,
  proximaTentativa,
  temAcesso,
} from "@/lib/acesso";
import { cepValido, lerValidade, problemaNoCartao, somenteDigitos } from "@/lib/cartao";
import {
  cancelarAssinaturaAsaas,
  criarAssinaturaCartao,
  criarClienteAsaas,
  ErroAsaas,
  STATUS_PAGOS,
  traduzErroAsaas,
  vencimento,
  type ConfigAsaas,
} from "@/lib/asaas";

/**
 * POST /api/checkout -> assina a calculadora no cartão de crédito.
 *
 *   corpo: { cartao: { nome, numero, validade, cvv },
 *            titular: { documento, cep, numeroEndereco, telefone } }
 *
 *   resposta: { teste: true, testeAte, primeiraCobranca, valor }   dias grátis
 *           | { cobrando: true, valor }                           cobra já (webhook libera)
 *           | { liberado: true }                                  cortesia
 *           | { erro, campo? }
 *
 * Quem nunca pagou nem usou o teste (nesta conta ou com o mesmo CPF/CNPJ)
 * ganha os dias grátis: a assinatura nasce no Asaas com a 1ª mensalidade
 * para daqui a N dias, e o app abre na hora. Os outros assinam com a 1ª
 * mensalidade cobrada no ato, e o webhook libera quando ela confirmar.
 * Depois, o Asaas renova sozinho todo mês até o lojista cancelar.
 *
 * SEGURANÇA DO CARTÃO: os dados chegam aqui em HTTPS, são conferidos e vão
 * direto ao Asaas. Nada do cartão é gravado no banco nem escrito em log —
 * só os 4 últimos dígitos e a bandeira, para a tela mostrar. Os logs de
 * erro registram apenas o status e a mensagem do Asaas.
 *
 * A conta vem da SESSÃO, nunca do corpo. O preço vem do config, nunca da tela.
 */

interface Corpo {
  cartao?: { nome?: string; numero?: string; validade?: string; cvv?: string };
  titular?: { documento?: string; cep?: string; numeroEndereco?: string; telefone?: string };
}

function texto(v: unknown, max = 80): string {
  return typeof v === "string" ? v.slice(0, max) : "";
}

function erro(mensagem: string, status = 400, campo?: string) {
  return NextResponse.json({ erro: mensagem, ...(campo ? { campo } : {}) }, { status });
}

/** Um teste grátis por CPF/CNPJ, sem guardar o documento em claro. */
function hashDocumento(documento: string): string {
  return createHash("sha256").update(`locus-teste:${somenteDigitos(documento)}`).digest("hex");
}

function ipDe(request: Request): string {
  const encaminhado = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return encaminhado || request.headers.get("x-real-ip") || "127.0.0.1";
}

interface Conta {
  id: string;
  nome: string | null;
  nome_loja: string | null;
  email: string | null;
  acesso: string;
  acesso_ate: string | null;
  bloqueado: boolean | null;
  asaas_customer_id: string | null;
  asaas_assinatura_id: string | null;
  assinatura_status: string | null;
  teste_ate: string | null;
  cartao_tentativas: number | null;
  cartao_tentativa_em: string | null;
}

export async function POST(request: Request) {
  const supabase = await getSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return erro("Entre na sua conta para continuar.", 401);

  const apiKey = process.env.ASAAS_API_KEY;
  if (!apiKey) {
    console.error("[checkout] ASAAS_API_KEY ausente");
    return erro("O pagamento ainda não está configurado. Avise o suporte.", 503);
  }
  const cfg: ConfigAsaas = {
    apiKey,
    ambiente: process.env.ASAAS_ENV,
    url: process.env.ASAAS_API_URL,
  };

  /* ---------- 1. Dados do formulário, conferidos de novo aqui ---------- */
  const corpo = ((await request.json().catch(() => ({}))) ?? {}) as Corpo;
  const cartao = {
    nome: texto(corpo.cartao?.nome),
    numero: texto(corpo.cartao?.numero, 30),
    validade: texto(corpo.cartao?.validade, 10),
    cvv: texto(corpo.cartao?.cvv, 6),
  };
  const titular = {
    documento: texto(corpo.titular?.documento, 20),
    cep: texto(corpo.titular?.cep, 12),
    numeroEndereco: texto(corpo.titular?.numeroEndereco, 10).trim(),
    telefone: texto(corpo.titular?.telefone, 20),
  };
  const agora = new Date();
  const problema = problemaNoCartao(cartao, agora);
  if (problema) return erro(problema.erro, 400, problema.campo);
  if (!documentoValido(titular.documento)) return erro("CPF ou CNPJ inválido. Confira os números.", 400, "documento");
  if (!cepValido(titular.cep)) return erro("CEP inválido (8 números).", 400, "cep");
  if (!titular.numeroEndereco) return erro("Informe o número do endereço (ou S/N).", 400, "numeroEndereco");
  const tel = somenteDigitos(titular.telefone);
  if (tel.length !== 10 && tel.length !== 11) return erro("Celular inválido. Use DDD + número.", 400, "telefone");
  const validade = lerValidade(cartao.validade, agora)!;

  try {
    const admin = getSupabaseAdmin();
    const cobranca = await lerConfigCobranca(admin);
    const valor = cobranca.precoRenovacao;
    if (!valor) return erro("O preço ainda não foi definido. Avise o suporte.", 503);

    const { data: r, error } = await admin
      .from("restaurantes")
      .select(
        "id, nome, nome_loja, email, acesso, acesso_ate, bloqueado, asaas_customer_id, " +
          "asaas_assinatura_id, assinatura_status, teste_ate, cartao_tentativas, cartao_tentativa_em"
      )
      .eq("id", user.id)
      .single();
    if (error || !r) return erro("Sua conta ainda não terminou de ser criada. Recarregue a página.", 409);
    const conta = r as unknown as Conta;

    if (conta.bloqueado) return erro("Esta conta está bloqueada. Fale com o suporte.", 403);
    if (conta.acesso === "liberado") return NextResponse.json({ liberado: true });

    const assinaturaViva =
      Boolean(conta.asaas_assinatura_id) &&
      (conta.assinatura_status === "teste" || conta.assinatura_status === "ativa");
    if (assinaturaViva && temAcesso(conta, cobranca, agora)) {
      return erro(
        "Você já tem uma assinatura ativa. Para trocar o cartão, cancele em Minha assinatura e assine de novo.",
        409
      );
    }

    /* ---------- 2. Freio contra teste de cartão roubado -------------- */
    const tentativa = proximaTentativa(conta.cartao_tentativas ?? 0, conta.cartao_tentativa_em, agora);
    if (!tentativa.permitido) {
      return erro("Muitas tentativas de cartão. Espere uma hora e tente de novo.", 429);
    }
    await admin
      .from("restaurantes")
      .update({ cartao_tentativas: tentativa.tentativas, cartao_tentativa_em: tentativa.desde.toISOString() })
      .eq("id", conta.id);

    /* ---------- 3. Ganha os dias grátis? ------------------------------ */
    const { count: pagos } = await admin
      .from("compras")
      .select("id", { count: "exact", head: true })
      .eq("restaurante_id", conta.id)
      .in("status", [...STATUS_PAGOS]);
    const hash = hashDocumento(titular.documento);
    const { count: mesmoDocumento } = await admin
      .from("restaurantes")
      .select("id", { count: "exact", head: true })
      .eq("documento_hash", hash)
      .not("teste_ate", "is", null)
      .neq("id", conta.id);
    const teste = podeUsarTeste({
      pagouAlgumaVez: (pagos ?? 0) > 0,
      testeAte: conta.teste_ate,
      documentoJaUsouTeste: (mesmoDocumento ?? 0) > 0,
      diasTeste: cobranca.diasTeste,
    });

    /* ---------- 4. Assinatura antiga vencida: encerra antes ----------- */
    // Sem isso, o cartão antigo continuaria sendo cobrado junto com o novo.
    if (assinaturaViva) {
      await cancelarAssinaturaAsaas(cfg, conta.asaas_assinatura_id!);
      await admin.from("restaurantes").update({ assinatura_status: "cancelada" }).eq("id", conta.id);
    }

    /* ---------- 5. Cliente no Asaas ---------------------------------- */
    const nome = conta.nome_loja || conta.nome || user.email || "Cliente";
    const email = conta.email ?? user.email ?? "";
    let clienteId = conta.asaas_customer_id;
    if (!clienteId) {
      const cliente = await criarClienteAsaas(cfg, {
        nome,
        email: email || null,
        documento: titular.documento,
        telefone: tel,
        referencia: conta.id,
      });
      clienteId = cliente.id;
      await admin.from("restaurantes").update({ asaas_customer_id: clienteId }).eq("id", conta.id);
    }

    /* ---------- 6. A assinatura ------------------------------------- */
    const proximaCobranca = vencimento(agora, teste ? cobranca.diasTeste : 0);
    const sub = await criarAssinaturaCartao(cfg, {
      clienteId,
      valor,
      proximaCobranca,
      descricao: "Calculadora de CMV Locus — mensalidade (renova todo mês; cancele quando quiser)",
      referencia: conta.id,
      cartao: { nome: cartao.nome, numero: cartao.numero, mes: validade.mes, ano: validade.ano, cvv: cartao.cvv },
      titular: {
        nome: cartao.nome,
        email,
        documento: titular.documento,
        cep: titular.cep,
        numeroEndereco: titular.numeroEndereco,
        telefone: tel,
      },
      ip: ipDe(request),
    });

    const mudanca: Record<string, unknown> = {
      asaas_assinatura_id: sub.id,
      assinatura_status: teste ? "teste" : "ativa",
      cartao_final: (sub.creditCard?.creditCardNumber ?? somenteDigitos(cartao.numero)).slice(-4),
      cartao_bandeira: sub.creditCard?.creditCardBrand ?? null,
      documento_hash: hash,
      cartao_tentativas: 0,
      cartao_tentativa_em: null,
    };
    let testeAte: string | null = null;
    if (teste) {
      const prazos = prazosDoTeste(agora, cobranca.diasTeste);
      testeAte = prazos.testeAte.toISOString();
      mudanca.teste_ate = testeAte;
      const atual = conta.acesso_ate ? new Date(conta.acesso_ate).getTime() : 0;
      if (prazos.acessoAte.getTime() > atual) mudanca.acesso_ate = prazos.acessoAte.toISOString();
    }
    const { error: erroConta } = await admin.from("restaurantes").update(mudanca).eq("id", conta.id);
    if (erroConta) {
      // A assinatura existe no Asaas; sem gravar aqui, o lojista não entraria
      // e seria cobrado. Desfaz no Asaas e pede para tentar de novo.
      console.error("[checkout] assinatura criada mas não gravada:", erroConta.message);
      await cancelarAssinaturaAsaas(cfg, sub.id).catch(() => undefined);
      return erro("Não foi possível concluir agora. Nada foi cobrado — tente de novo.", 500);
    }

    return teste
      ? NextResponse.json({ teste: true, testeAte, primeiraCobranca: proximaCobranca, valor })
      : NextResponse.json({ cobrando: true, valor });
  } catch (e) {
    // Só status e mensagem do Asaas — nunca o corpo da requisição.
    console.error("[checkout] erro:", e instanceof ErroAsaas ? `${e.status} ${e.message}` : String(e));
    await anotarRecusa(getSupabaseAdmin(), user.id, e);
    return erro(traduzErroAsaas(e), 502);
  }
}
