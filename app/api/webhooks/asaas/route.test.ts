import { describe, it, expect, beforeEach, vi } from "vitest";

/**
 * O webhook decide quem tem acesso pago. Roda contra um banco de mentira
 * em memória: cobre token, liberação, estorno, evento duplicado, evento
 * atrasado e cobrança sem conta.
 */

type Linha = Record<string, unknown>;
let db: Record<string, Linha[]>;

function fakeAdmin() {
  function from(tabela: string) {
    const filtros: ((r: Linha) => boolean)[] = [];
    let modo: "select" | "insert" | "update" | "upsert" = "select";
    let dados: Linha | Linha[] | null = null;
    let conflito = "";
    let unico = false;
    const q = {
      select() { return q; },
      eq(c: string, v: unknown) { filtros.push((r) => r[c] === v); return q; },
      neq(c: string, v: unknown) { filtros.push((r) => r[c] !== v); return q; },
      maybeSingle() { unico = true; return q; },
      insert(d: Linha | Linha[]) { modo = "insert"; dados = d; return q; },
      update(d: Linha) { modo = "update"; dados = d; return q; },
      upsert(d: Linha, o: { onConflict: string }) { modo = "upsert"; dados = d; conflito = o.onConflict; return q; },
      then(ok: (v: { data: unknown; error: unknown }) => unknown) {
        const t = (db[tabela] ??= []);
        if (modo === "insert") {
          for (const d of [dados].flat() as Linha[]) t.push({ ...d });
          return ok({ data: null, error: null });
        }
        if (modo === "upsert") {
          const d = dados as Linha;
          const ex = t.find((r) => r[conflito] === d[conflito]);
          if (ex) Object.assign(ex, d); else t.push({ ...d });
          return ok({ data: null, error: null });
        }
        const alvo = t.filter((r) => filtros.every((f) => f(r)));
        if (modo === "update") { for (const r of alvo) Object.assign(r, dados); return ok({ data: alvo, error: null }); }
        return ok({ data: unico ? alvo[0] ?? null : alvo, error: null });
      },
    };
    return q;
  }
  return { from };
}

vi.mock("@/lib/supabaseAdmin", () => ({ getSupabaseAdmin: () => fakeAdmin() }));

const { POST } = await import("./route");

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
    expect(conta().acesso_ate).toBe(antes);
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
