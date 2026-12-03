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

beforeEach(() => {
  process.env.ASAAS_WEBHOOK_TOKEN = TOKEN;
  db = {
    restaurantes: [{ id: CONTA, acesso: "pendente" }],
    compras: [{ restaurante_id: CONTA, asaas_payment_id: "pay_1", status: "PENDING" }],
    eventos_webhook: [],
  };
});

describe("webhook do Asaas", () => {
  it("sem token: 401 e nada muda", async () => {
    const r = await POST(req(evento("PAYMENT_CONFIRMED", "e1", "CONFIRMED"), null));
    expect(r.status).toBe(401);
    expect(conta().acesso).toBe("pendente");
  });

  it("token errado: 401 e nada muda", async () => {
    const r = await POST(req(evento("PAYMENT_CONFIRMED", "e1", "CONFIRMED"), "outro-token-de-mesmo-tam"));
    expect(r.status).toBe(401);
    expect(conta().acesso).toBe("pendente");
  });

  it("sem ASAAS_WEBHOOK_TOKEN configurado: 503, nunca aceita", async () => {
    delete process.env.ASAAS_WEBHOOK_TOKEN;
    const r = await POST(req(evento("PAYMENT_CONFIRMED", "e1", "CONFIRMED")));
    expect(r.status).toBe(503);
    expect(conta().acesso).toBe("pendente");
  });

  it("pagamento confirmado libera e registra o evento", async () => {
    const r = await POST(req(evento("PAYMENT_CONFIRMED", "e1", "CONFIRMED")));
    expect(r.status).toBe(200);
    expect(conta().acesso).toBe("liberado");
    expect(conta().acesso_liberado_em).toBeTruthy();
    expect(db.compras[0].status).toBe("CONFIRMED");
    expect(db.eventos_webhook.map((e) => e.event_id)).toContain("e1");
  });

  it("evento repetido não faz nada de novo", async () => {
    await POST(req(evento("PAYMENT_CONFIRMED", "e1", "CONFIRMED")));
    const primeiro = conta().acesso_liberado_em;
    const r = await POST(req(evento("PAYMENT_CONFIRMED", "e1", "CONFIRMED")));
    expect(await r.json()).toMatchObject({ duplicado: true });
    expect(conta().acesso_liberado_em).toBe(primeiro);
  });

  it("estorno revoga", async () => {
    await POST(req(evento("PAYMENT_CONFIRMED", "e1", "CONFIRMED")));
    await POST(req(evento("PAYMENT_REFUNDED", "e2", "REFUNDED")));
    expect(conta().acesso).toBe("pendente");
    expect(db.compras[0].status).toBe("REFUNDED");
  });

  it("confirmado atrasado não desfaz o estorno", async () => {
    await POST(req(evento("PAYMENT_CONFIRMED", "e1", "CONFIRMED")));
    await POST(req(evento("PAYMENT_REFUNDED", "e2", "REFUNDED")));
    await POST(req(evento("PAYMENT_RECEIVED", "e3", "RECEIVED")));
    expect(conta().acesso).toBe("pendente");
    expect(db.compras[0].status).toBe("REFUNDED");
  });

  it("estorno de uma cobrança não tira quem tem outra paga", async () => {
    db.compras.push({ restaurante_id: CONTA, asaas_payment_id: "pay_2", status: "RECEIVED" });
    conta().acesso = "liberado";
    await POST(req(evento("PAYMENT_REFUNDED", "e2", "REFUNDED")));
    expect(conta().acesso).toBe("liberado");
  });

  it("cobrança sem compra local, mas com a conta na referência, ainda libera", async () => {
    db.compras = [];
    await POST(req(evento("PAYMENT_RECEIVED", "e1", "RECEIVED")));
    expect(conta().acesso).toBe("liberado");
    expect(db.compras).toHaveLength(1);
  });

  it("referência de conta que não existe não libera ninguém", async () => {
    db.compras = [];
    const r = await POST(req(evento("PAYMENT_RECEIVED", "e1", "RECEIVED", {
      externalReference: "11111111-2222-3333-4444-555555555555",
    })));
    expect(r.status).toBe(200);
    expect(conta().acesso).toBe("pendente");
    expect(db.compras).toHaveLength(0);
  });

  it("corpo autêntico mas sem cobrança: 200 ignorado (não trava a fila do Asaas)", async () => {
    const r = await POST(req({ event: "ACCOUNT_STATUS_UPDATED" }));
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ignorado: true });
  });
});
