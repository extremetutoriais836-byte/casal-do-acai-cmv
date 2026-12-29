import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

/**
 * Assinatura no cartão com teste grátis. Banco e Asaas de mentira: cobre
 * quem ganha os dias grátis, quem paga na hora, os freios (assinatura já
 * ativa, tentativas, documento repetido) e que o cartão não vaza em log.
 */

type Linha = Record<string, unknown>;
let db: Record<string, Linha[]>;
let usuario: { id: string; email: string } | null;

function fakeAdmin() {
  function from(tabela: string) {
    const filtros: ((r: Linha) => boolean)[] = [];
    let modo: "select" | "update" = "select";
    let dados: Linha | null = null;
    let unico = false;
    let contar = false;
    const q = {
      select(_c?: string, o?: { head?: boolean }) { if (o?.head) contar = true; return q; },
      eq(c: string, v: unknown) { filtros.push((r) => r[c] === v); return q; },
      neq(c: string, v: unknown) { filtros.push((r) => r[c] !== v); return q; },
      in(c: string, v: unknown[]) { filtros.push((r) => v.includes(r[c])); return q; },
      // Só o uso da rota: .not(coluna, "is", null).
      not(c: string) { filtros.push((r) => r[c] !== null && r[c] !== undefined); return q; },
      single() { unico = true; return q; },
      maybeSingle() { unico = true; return q; },
      update(d: Linha) { modo = "update"; dados = d; return q; },
      then(ok: (v: unknown) => unknown) {
        const t = (db[tabela] ??= []);
        if (tabela === "config_app") {
          return ok({ data: t, error: null });
        }
        const alvo = t.filter((r) => filtros.every((f) => f(r)));
        if (modo === "update") { for (const r of alvo) Object.assign(r, dados); return ok({ data: alvo, error: null }); }
        if (contar) return ok({ data: null, error: null, count: alvo.length });
        return ok({ data: unico ? alvo[0] ?? null : alvo, error: null });
      },
    };
    return q;
  }
  // A função real mora em schema_seguranca.sql; aqui, só o que a rota espera dela.
  async function rpc(_nome: string, a: { p_conta: string }) {
    const r = db.restaurantes.find((x) => x.id === a.p_conta)!;
    if (r.checkout_desde) return { data: "ocupado", error: null };
    if (Number(r.cartao_tentativas) >= 5) return { data: respostaCheia, error: null };
    r.cartao_tentativas = Number(r.cartao_tentativas ?? 0) + 1;
    r.checkout_desde = new Date().toISOString();
    return { data: "ok", error: null };
  }
  return { from, rpc };
}

vi.mock("@/lib/supabaseAdmin", () => ({ getSupabaseAdmin: () => fakeAdmin() }));
vi.mock("@/lib/supabaseServer", () => ({
  getSupabaseServer: async () => ({ auth: { getUser: async () => ({ data: { user: usuario } }) } }),
}));

const { POST } = await import("./route");

const CONTA = "7308c5a5-4cca-46f5-84d4-142e4f9ac378";
const OUTRA = "11111111-2222-3333-4444-555555555555";
const NUMERO = "4111 1111 1111 1111";
const DIA = 86_400_000;

let chamadasAsaas: { url: string; metodo: string; corpo: Linha | null }[];
let respostaCheia = "tentativas";
let vivasNoAsaas: Linha[];
let respostaAssinatura: { status: number; corpo: unknown };

function formulario(extra: Linha = {}) {
  return {
    cartao: { nome: "Maria Silva", numero: NUMERO, validade: "12/30", cvv: "123" },
    titular: { documento: "111.444.777-35", cep: "01310-100", numeroEndereco: "100", telefone: "(11) 98765-4321" },
    ...extra,
  };
}

function req(corpo: unknown) {
  return new Request("http://x/api/checkout", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "200.1.2.3, 10.0.0.1" },
    body: JSON.stringify(corpo),
  });
}

const conta = () => db.restaurantes.find((r) => r.id === CONTA)!;

beforeEach(() => {
  process.env.ASAAS_API_KEY = "$aact_hmlg_teste";
  usuario = { id: CONTA, email: "loja@exemplo-teste.invalid" };
  db = {
    config_app: [
      { chave: "cobranca_ativa", valor: true },
      { chave: "preco_renovacao", valor: 19.9 },
      { chave: "dias_teste", valor: 7 },
    ],
    restaurantes: [{ id: CONTA, nome: "Loja", acesso: "pendente", acesso_ate: null, cartao_tentativas: 0 }],
    compras: [],
  };
  chamadasAsaas = [];
  vivasNoAsaas = [];
  respostaCheia = "tentativas";
  respostaAssinatura = {
    status: 200,
    corpo: { id: "sub_1", status: "ACTIVE", creditCard: { creditCardNumber: "1111", creditCardBrand: "VISA" } },
  };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const corpo = init.body ? (JSON.parse(String(init.body)) as Linha) : null;
    chamadasAsaas.push({ url, metodo: String(init.method), corpo });
    if (url.endsWith("/customers")) return new Response(JSON.stringify({ id: "cus_1" }), { status: 200 });
    if (init.method === "GET" && url.includes("/subscriptions?")) {
      return new Response(JSON.stringify({ data: vivasNoAsaas }), { status: 200 });
    }
    if (url.endsWith("/subscriptions")) {
      return new Response(JSON.stringify(respostaAssinatura.corpo), { status: respostaAssinatura.status });
    }
    return new Response("{}", { status: 200 });
  });
});

afterEach(() => vi.unstubAllGlobals());

function assinaturaEnviada() {
  return chamadasAsaas.find((c) => c.url.endsWith("/subscriptions"))!.corpo as Linha;
}

describe("checkout — teste grátis no cartão", () => {
  it("conta nova: assinatura com 1ª cobrança em 7 dias e o app abre já", async () => {
    const r = await POST(req(formulario()));
    const dados = (await r.json()) as Linha;
    expect(r.status).toBe(200);
    expect(dados.teste).toBe(true);
    expect(dados.valor).toBe(19.9);

    const sub = assinaturaEnviada();
    expect(sub).toMatchObject({ customer: "cus_1", billingType: "CREDIT_CARD", cycle: "MONTHLY", value: 19.9, externalReference: CONTA, remoteIp: "200.1.2.3" });
    expect((sub.creditCard as Linha).number).toBe("4111111111111111");
    expect((sub.creditCard as Linha).expiryYear).toBe("2030");
    const em7 = Math.round((Date.parse(String(sub.nextDueDate)) - Date.now()) / DIA);
    expect(em7).toBeGreaterThanOrEqual(6);
    expect(em7).toBeLessThanOrEqual(7);

    const c = conta();
    expect(c).toMatchObject({ asaas_assinatura_id: "sub_1", assinatura_status: "teste", cartao_final: "1111", cartao_bandeira: "VISA", asaas_customer_id: "cus_1" });
    const diasDeAcesso = Math.round((Date.parse(String(c.acesso_ate)) - Date.now()) / DIA);
    expect(diasDeAcesso).toBe(8); // 7 grátis + 1 de folga para a cobrança
    expect(c.teste_ate).toBeTruthy();
    expect(String(c.documento_hash)).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(db)).not.toContain("4111111111111111");
  });

  it("quem já pagou alguma vez não ganha teste: 1ª mensalidade cobrada hoje", async () => {
    db.compras.push({ restaurante_id: CONTA, status: "CONFIRMED" });
    const r = await POST(req(formulario()));
    const dados = (await r.json()) as Linha;
    expect(dados.cobrando).toBe(true);
    const hoje = Math.round((Date.parse(String(assinaturaEnviada().nextDueDate)) - Date.now()) / DIA);
    expect(hoje).toBeLessThanOrEqual(0);
    expect(conta().assinatura_status).toBe("ativa");
    expect(conta().teste_ate).toBeUndefined();
    expect(conta().acesso_ate).toBeNull(); // o webhook libera quando a cobrança confirmar
  });

  it("o mesmo CPF já usou o teste em outra conta: sem teste", async () => {
    await POST(req(formulario()));
    const hash = conta().documento_hash;
    db.restaurantes.push({ id: OUTRA, nome: "Outra", acesso: "pendente", acesso_ate: null, cartao_tentativas: 0 });
    usuario = { id: OUTRA, email: "outra@exemplo-teste.invalid" };
    db.restaurantes.find((r) => r.id === OUTRA)!.asaas_customer_id = null;
    const r = await POST(req(formulario()));
    expect(((await r.json()) as Linha).cobrando).toBe(true);
    expect(db.restaurantes.find((r) => r.id === OUTRA)!.documento_hash).toBe(hash);
  });

  it("cartão com número errado: 400, nada vai ao Asaas", async () => {
    const r = await POST(req(formulario({ cartao: { nome: "Maria Silva", numero: "4111 1111 1111 1112", validade: "12/30", cvv: "123" } })));
    expect(r.status).toBe(400);
    expect(((await r.json()) as Linha).campo).toBe("numero");
    expect(chamadasAsaas).toHaveLength(0);
  });

  it("assinatura ainda valendo: 409, não cria outra", async () => {
    Object.assign(conta(), { asaas_assinatura_id: "sub_0", assinatura_status: "teste", acesso_ate: new Date(Date.now() + 3 * DIA).toISOString() });
    const r = await POST(req(formulario()));
    expect(r.status).toBe(409);
    expect(chamadasAsaas).toHaveLength(0);
  });

  it("assinatura antiga vencida: cancela no Asaas antes de criar a nova", async () => {
    Object.assign(conta(), { asaas_assinatura_id: "sub_0", assinatura_status: "ativa", acesso_ate: new Date(Date.now() - DIA).toISOString(), asaas_customer_id: "cus_1" });
    db.compras.push({ restaurante_id: CONTA, status: "CONFIRMED" });
    await POST(req(formulario()));
    const ordem = chamadasAsaas.filter((c) => c.metodo !== "GET").map((c) => `${c.metodo} ${c.url.replace(/^.*\/v3/, "")}`);
    expect(ordem).toEqual(["DELETE /subscriptions/sub_0", "POST /subscriptions"]);
    expect(conta().asaas_assinatura_id).toBe("sub_1");
  });

  it("depois de 5 tentativas na hora: 429", async () => {
    Object.assign(conta(), { cartao_tentativas: 5, cartao_tentativa_em: new Date().toISOString() });
    const r = await POST(req(formulario()));
    expect(r.status).toBe(429);
    expect(chamadasAsaas).toHaveLength(0);
  });

  it("cartão recusado pelo Asaas: mensagem clara, nada gravado como assinatura, e o número não vai para o log", async () => {
    respostaAssinatura = { status: 400, corpo: { errors: [{ code: "invalid_creditCard", description: "Transação não autorizada." }] } };
    const logs: string[] = [];
    const erroOriginal = console.error;
    console.error = (...a: unknown[]) => { logs.push(a.map(String).join(" ")); };
    const r = await POST(req(formulario()));
    console.error = erroOriginal;
    const dados = (await r.json()) as Linha;
    expect(r.status).toBe(502);
    expect(String(dados.erro)).toMatch(/cartão foi recusado/i);
    expect(conta().asaas_assinatura_id).toBeUndefined();
    expect(conta().cartao_tentativas).toBe(1);
    expect(logs.join("\n")).not.toContain("4111");
  });

  it("sem sessão: 401", async () => {
    usuario = null;
    const r = await POST(req(formulario()));
    expect(r.status).toBe(401);
  });

  it("cortesia não paga nada", async () => {
    conta().acesso = "liberado";
    const r = await POST(req(formulario()));
    expect(((await r.json()) as Linha).liberado).toBe(true);
    expect(chamadasAsaas).toHaveLength(0);
  });

  const emDias = (iso: unknown) => Math.round((Date.parse(String(iso)) - Date.now()) / DIA);

  it("conta nascida num link de 30 dias: cobrança em 30 dias", async () => {
    db.links_teste = [{ codigo: "clientes", nome: "x", dias: 30, ativo: true, limite_usos: null, expira_em: null }];
    conta().link_teste = "clientes";
    const r = await POST(req({ ...formulario(), oferta: { dias: 30, valor: 19.9 } }));
    expect(((await r.json()) as Linha).teste).toBe(true);
    expect(emDias(conta().teste_ate)).toBe(30);
    expect(emDias(assinaturaEnviada().nextDueDate)).toBeGreaterThanOrEqual(29);
  });

  it("link desativado ou inventado: valem os dias padrão, e a tela é avisada", async () => {
    db.links_teste = [{ codigo: "clientes", nome: "x", dias: 30, ativo: false, limite_usos: null, expira_em: null }];
    conta().link_teste = "clientes";
    const r = await POST(req({ ...formulario(), oferta: { dias: 30, valor: 19.9 } }));
    expect(r.status).toBe(409);
    expect(((await r.json()) as Linha).oferta).toEqual({ dias: 7, valor: 19.9, teste: true });
    expect(chamadasAsaas).toHaveLength(0);
    expect(conta().checkout_desde).toBeNull();
  });

  it("CPF que já testou e tela prometendo R$ 0,00 hoje: não cobra sem novo aceite", async () => {
    await POST(req(formulario()));
    db.restaurantes.push({ id: OUTRA, nome: "Outra", acesso: "pendente", acesso_ate: null, cartao_tentativas: 0 });
    usuario = { id: OUTRA, email: "outra@exemplo-teste.invalid" };
    chamadasAsaas = [];
    const r = await POST(req({ ...formulario(), oferta: { dias: 7, valor: 19.9 } }));
    expect(r.status).toBe(409);
    expect(((await r.json()) as Linha).oferta).toEqual({ dias: 0, valor: 19.9, teste: false });
    expect(chamadasAsaas).toHaveLength(0);
    const r2 = await POST(req({ ...formulario(), oferta: { dias: 0, valor: 19.9 } }));
    expect(((await r2.json()) as Linha).cobrando).toBe(true);
  });

  it("quem ganhou dias pelo painel só é cobrado depois deles", async () => {
    conta().acesso_ate = new Date(Date.now() + 20 * DIA).toISOString();
    await POST(req(formulario()));
    expect(emDias(conta().teste_ate)).toBe(20);
  });

  it("dois envios ao mesmo tempo: só um vira assinatura", async () => {
    const rs = await Promise.all([POST(req(formulario())), POST(req(formulario()))]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(chamadasAsaas.filter((c) => c.metodo === "POST" && c.url.endsWith("/subscriptions"))).toHaveLength(1);
  });

  it("assinatura órfã no Asaas (envio que caiu no meio) é encerrada antes da nova", async () => {
    conta().asaas_customer_id = "cus_1";
    vivasNoAsaas = [{ id: "sub_orfa", externalReference: CONTA }, { id: "sub_gestao", externalReference: null }];
    await POST(req(formulario()));
    const apagadas = chamadasAsaas.filter((c) => c.metodo === "DELETE").map((c) => c.url.split("/").pop());
    expect(apagadas).toEqual(["sub_orfa"]);
  });

  it("cartão recusado solta a trava, para ele tentar outro cartão", async () => {
    respostaAssinatura = { status: 400, corpo: { errors: [{ description: "Cartão recusado" }] } };
    await POST(req(formulario()));
    expect(conta().checkout_desde).toBeNull();
  });

  it("o Asaas não responde: conta segue travada e a tela manda esperar", async () => {
    vi.stubGlobal("fetch", async () => { throw new DOMException("x", "TimeoutError"); });
    const r = await POST(req(formulario()));
    expect(r.status).toBe(504);
    expect(conta().checkout_desde).toBeTruthy();
  });
});
