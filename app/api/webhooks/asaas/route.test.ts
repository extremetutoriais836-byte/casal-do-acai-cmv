import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { clienteDe, novoBanco, SQL_DA_ETAPA_1, SQL_EM_PRODUCAO } from "@/testes/banco";

/**
 * O webhook decide quem tem acesso pago. Roda contra um Postgres em memória
 * com o SQL de verdade: cobre token, liberação, estorno, evento duplicado,
 * evento atrasado e cobrança sem conta.
 */

type Linha = Record<string, unknown>;
/** Espelho das tabelas: vai para o banco antes de cada aviso e volta depois. */
let db: Record<string, Linha[]>;
let pg: PGlite;

vi.mock("@/lib/supabaseAdmin", () => ({ getSupabaseAdmin: () => clienteDe(pg) }));

const rota = (await import("./route")).POST;

async function POST(r: Request) {
  await pg.exec("truncate public.restaurantes, public.compras, public.eventos_webhook cascade");
  for (const t of ["restaurantes", "compras", "eventos_webhook"]) {
    for (const l of db[t]) {
      const d: Linha = t === "restaurantes" ? { nome: "Loja", ...l } : t === "compras" ? { valor: 97, tipo: "primeira", ...l } : l;
      const k = Object.keys(d);
      await pg.query(`insert into public.${t} (${k.join(",")}) values (${k.map((_, i) => `$${i + 1}`).join(",")})`, Object.values(d));
    }
  }
  const resposta = await rota(r);
  for (const t of ["restaurantes", "compras", "eventos_webhook"]) {
    db[t] = (await pg.query<{ j: Linha }>(`select to_jsonb(x) j from public.${t} x`)).rows.map((x) => x.j);
  }
  return resposta;
}

beforeAll(async () => {
  pg = await novoBanco([...SQL_EM_PRODUCAO, ...SQL_DA_ETAPA_1]);
}, 60_000);

const CONTA = "7308c5a5-4cca-46f5-84d4-142e4f9ac378";
const TOKEN = "token-do-webhook-de-teste";

function req(corpo: unknown, token: string | null = TOKEN) {
  const h = new Headers({ "content-type": "application/json" });
  if (token) h.set("asaas-access-token", token);
  return new Request("http://x/api/webhooks/asaas", { method: "POST", headers: h, body: JSON.stringify(corpo) });
}

function evento(ev: string, idEvento: string, status: string, extra: Linha = {}) {
  return {
    id: idEvento,
    event: ev,
    payment: { id: "pay_1", customer: "cus_1", value: 97, status, invoiceUrl: "https://i/1", externalReference: CONTA, ...extra },
  };
}

const conta = () => db.restaurantes.find((r) => r.id === CONTA)!;
const DIA = 86_400_000;
/** Dias de validade a partir de agora (arredondado). */
const diasDeValidade = () =>
  conta().acesso_ate ? Math.round((new Date(String(conta().acesso_ate)).getTime() - Date.now()) / DIA) + 0 : null; // + 0: troca -0 por 0

beforeEach(() => {
  process.env.ASAAS_WEBHOOK_TOKEN = TOKEN;
  db = {
    restaurantes: [{ id: CONTA, acesso: "pendente", acesso_ate: null }],
    compras: [{ restaurante_id: CONTA, asaas_payment_id: "pay_1", status: "PENDING" }],
    eventos_webhook: [],
  };
});

describe("webhook do Asaas — assinatura mensal", () => {
  it("sem token: 401 e nada muda", async () => {
    const r = await POST(req(evento("PAYMENT_CONFIRMED", "e1", "CONFIRMED"), null));
    expect(r.status).toBe(401);
    expect(conta().acesso_ate).toBeNull();
  });

  it("token errado: 401 e nada muda", async () => {
    const r = await POST(req(evento("PAYMENT_CONFIRMED", "e1", "CONFIRMED"), "outro-token-de-mesmo-tam"));
    expect(r.status).toBe(401);
    expect(conta().acesso_ate).toBeNull();
  });

  it("sem ASAAS_WEBHOOK_TOKEN configurado: 503, nunca aceita", async () => {
    delete process.env.ASAAS_WEBHOOK_TOKEN;
    const r = await POST(req(evento("PAYMENT_CONFIRMED", "e1", "CONFIRMED")));
    expect(r.status).toBe(503);
    expect(conta().acesso_ate).toBeNull();
  });

  it("primeiro pagamento: 1 mês de validade, a partir de agora", async () => {
    const r = await POST(req(evento("PAYMENT_CONFIRMED", "e1", "CONFIRMED")));
    expect(r.status).toBe(200);
    expect(diasDeValidade()).toBeGreaterThanOrEqual(28);
    expect(diasDeValidade()).toBeLessThanOrEqual(31);
    expect(conta().acesso).toBe("pendente"); // assinante não vira cortesia
    expect(db.compras[0].status).toBe("CONFIRMED");
    expect(db.eventos_webhook.map((e) => e.event_id)).toContain("e1");
  });

  it("cartão avisa duas vezes (confirmado + recebido): estende UMA vez", async () => {
    await POST(req(evento("PAYMENT_CONFIRMED", "e1", "CONFIRMED")));
    const depoisDoPrimeiro = conta().acesso_ate;
    await POST(req(evento("PAYMENT_RECEIVED", "e2", "RECEIVED")));
    expect(conta().acesso_ate).toBe(depoisDoPrimeiro);
    expect(db.compras[0].status).toBe("RECEIVED");
  });

  it("evento repetido não faz nada de novo", async () => {
    await POST(req(evento("PAYMENT_CONFIRMED", "e1", "CONFIRMED")));
    const antes = conta().acesso_ate;
    const r = await POST(req(evento("PAYMENT_CONFIRMED", "e1", "CONFIRMED")));
    expect(await r.json()).toMatchObject({ duplicado: true });
    expect(Date.parse(String(conta().acesso_ate))).toBe(Date.parse(String(antes)));
  });

  it("renovar antes de vencer soma ao vencimento (não perde dias)", async () => {
    conta().acesso_ate = new Date(Date.now() + 10 * DIA).toISOString();
    db.compras.push({ restaurante_id: CONTA, asaas_payment_id: "pay_2", status: "PENDING" });
    await POST(req({ ...evento("PAYMENT_RECEIVED", "e9", "RECEIVED"), payment: { ...evento("x", "x", "RECEIVED").payment, id: "pay_2" } }));
    expect(diasDeValidade()).toBeGreaterThanOrEqual(10 + 28);
    expect(diasDeValidade()).toBeLessThanOrEqual(10 + 31);
  });

  it("estorno tira o mês de volta", async () => {
    await POST(req(evento("PAYMENT_CONFIRMED", "e1", "CONFIRMED")));
    await POST(req(evento("PAYMENT_REFUNDED", "e2", "REFUNDED")));
    expect(diasDeValidade()).toBe(0);
    expect(db.compras[0].status).toBe("REFUNDED");
  });

  it("estorno de um mês mantém o outro mês pago", async () => {
    conta().acesso_ate = new Date(Date.now() + 45 * DIA).toISOString(); // ~1,5 mês pago
    db.compras[0].status = "RECEIVED";
    await POST(req(evento("PAYMENT_REFUNDED", "e2", "REFUNDED")));
    expect(diasDeValidade()).toBeGreaterThanOrEqual(14);
    expect(diasDeValidade()).toBeLessThanOrEqual(17);
  });

  it("confirmado atrasado não desfaz o estorno", async () => {
    await POST(req(evento("PAYMENT_CONFIRMED", "e1", "CONFIRMED")));
    await POST(req(evento("PAYMENT_REFUNDED", "e2", "REFUNDED")));
    await POST(req(evento("PAYMENT_RECEIVED", "e3", "RECEIVED")));
    expect(diasDeValidade()).toBe(0);
    expect(db.compras[0].status).toBe("REFUNDED");
  });

  it("cobrança sem compra local, mas com a conta na referência, ainda estende", async () => {
    db.compras = [];
    await POST(req(evento("PAYMENT_RECEIVED", "e1", "RECEIVED")));
    expect(diasDeValidade()).toBeGreaterThanOrEqual(28);
    expect(db.compras).toHaveLength(1);
  });

  it("referência de conta que não existe não estende ninguém", async () => {
    db.compras = [];
    const r = await POST(req(evento("PAYMENT_RECEIVED", "e1", "RECEIVED", {
      externalReference: "11111111-2222-3333-4444-555555555555",
    })));
    expect(r.status).toBe(200);
    expect(conta().acesso_ate).toBeNull();
    expect(db.compras).toHaveLength(0);
  });

  it("corpo autêntico mas sem cobrança: 200 ignorado (não trava a fila do Asaas)", async () => {
    const r = await POST(req({ event: "ACCOUNT_STATUS_UPDATED" }));
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ignorado: true });
  });
});

describe("webhook do Asaas — mensalidade no cartão", () => {
  const SUB = "sub_123";
  function mensalidade(ev: string, idEvento: string, status: string, pagamento = "pay_m1") {
    // Sem externalReference de propósito: a conta tem de ser achada pela assinatura.
    return { id: idEvento, event: ev, payment: { id: pagamento, customer: "cus_9", subscription: SUB, value: 19.9, status, invoiceUrl: "https://i/m1" } };
  }

  beforeEach(() => {
    const fimDoTeste = new Date(Date.now() + 1 * DIA).toISOString();
    db = {
      restaurantes: [{ id: CONTA, acesso: "pendente", acesso_ate: fimDoTeste, asaas_assinatura_id: SUB, assinatura_status: "teste" }],
      compras: [],
      eventos_webhook: [],
    };
  });

  it("cobrança criada pela assinatura entra como primeira, pendente, sem mexer no acesso", async () => {
    const antes = conta().acesso_ate;
    await POST(req(mensalidade("PAYMENT_CREATED", "m0", "PENDING")));
    expect(db.compras).toHaveLength(1);
    expect(db.compras[0]).toMatchObject({ restaurante_id: CONTA, tipo: "primeira", status: "PENDING", invoice_url: "https://i/m1" });
    expect(Date.parse(String(conta().acesso_ate))).toBe(Date.parse(String(antes)));
    expect(conta().assinatura_status).toBe("teste");
  });

  it("1ª mensalidade paga: soma 1 mês ao fim do teste e a assinatura fica ativa", async () => {
    await POST(req(mensalidade("PAYMENT_CONFIRMED", "m1", "CONFIRMED")));
    expect(diasDeValidade()).toBeGreaterThanOrEqual(29);
    expect(diasDeValidade()).toBeLessThanOrEqual(32);
    expect(conta().assinatura_status).toBe("ativa");
    expect(db.compras[0].tipo).toBe("primeira");
  });

  it("mês seguinte vira renovação", async () => {
    await POST(req(mensalidade("PAYMENT_CONFIRMED", "m1", "CONFIRMED")));
    await POST(req(mensalidade("PAYMENT_CREATED", "m2", "PENDING", "pay_m2")));
    expect(db.compras.find((c) => c.asaas_payment_id === "pay_m2")?.tipo).toBe("renovacao");
  });

  it("assinatura apagada no Asaas vira cancelada aqui, sem tirar o acesso já pago", async () => {
    const antes = conta().acesso_ate;
    const r = await POST(req({ id: "s1", event: "SUBSCRIPTION_DELETED", subscription: { id: SUB, deleted: true } }));
    expect(r.status).toBe(200);
    expect(conta().assinatura_status).toBe("cancelada");
    expect(Date.parse(String(conta().acesso_ate))).toBe(Date.parse(String(antes)));
  });

  it("outros eventos de assinatura são ignorados", async () => {
    await POST(req({ id: "s2", event: "SUBSCRIPTION_UPDATED", subscription: { id: SUB, status: "ACTIVE" } }));
    expect(conta().assinatura_status).toBe("teste");
  });
});
