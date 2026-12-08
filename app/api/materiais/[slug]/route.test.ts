import { describe, it, expect, beforeEach, vi } from "vitest";

/**
 * O download dos bônus é o conteúdo pago de verdade. Testa quem passa e
 * quem não passa, com sessão e banco de mentira.
 */

let usuario: { id: string } | null;
let conta: { acesso: string; acesso_ate?: string | null; bloqueado: boolean } | null;
let config: { chave: string; valor: unknown }[];
let assinados: { arquivo: string; validade: number; download: unknown }[];
/** Quantas compras pagas a conta tem (0 = ainda no teste grátis). */
let pagos: number;

vi.mock("@/lib/supabaseServer", () => ({
  getSupabaseServer: async () => ({ auth: { getUser: async () => ({ data: { user: usuario } }) } }),
}));

vi.mock("@/lib/supabaseAdmin", () => ({
  getSupabaseAdmin: () => ({
    from(tabela: string) {
      const q = {
        select: () => q,
        eq: () => q,
        in: () => q,
        maybeSingle: () => Promise.resolve({ data: conta, error: null }),
        then: (ok: (v: unknown) => unknown) =>
          ok(
            tabela === "compras"
              ? { data: null, error: null, count: pagos }
              : { data: tabela === "config_app" ? config : [], error: null }
          ),
      };
      return q;
    },
    storage: {
      from: () => ({
        createSignedUrl: async (arquivo: string, validade: number, opt: { download: unknown }) => {
          assinados.push({ arquivo, validade, download: opt.download });
          return { data: { signedUrl: `https://storage/${arquivo}?token=x` }, error: null };
        },
      }),
    },
  }),
}));

const { GET } = await import("./route");

const chamar = (slug: string, json = true) =>
  GET(new Request(`http://app/api/materiais/${slug}${json ? "?link=1" : ""}`), {
    params: Promise.resolve({ slug }),
  });

beforeEach(() => {
  usuario = { id: "u1" };
  conta = { acesso: "liberado", bloqueado: false };
  config = [
    { chave: "cobranca_ativa", valor: true },
    { chave: "preco_primeiro_mes", valor: 49.9 },
  ];
  assinados = [];
  pagos = 1;
});

describe("download dos bônus", () => {
  it("conta paga baixa, com link curto e nome amigável", async () => {
    const r = await chamar("a-montagem");
    expect(r.status).toBe(200);
    expect((await r.json()).url).toContain("a-montagem.pdf");
    expect(assinados[0].validade).toBeLessThanOrEqual(300);
    expect(String(assinados[0].download)).toMatch(/A montagem\.pdf$/);
  });

  it("sem ?link=1 redireciona direto para o arquivo", async () => {
    const r = await chamar("a-montagem", false);
    expect(r.status).toBeGreaterThanOrEqual(300);
    expect(r.status).toBeLessThan(400);
    expect(r.headers.get("location")).toContain("a-montagem.pdf");
  });

  it("assinatura em dia baixa", async () => {
    conta = { acesso: "pendente", acesso_ate: new Date(Date.now() + 86_400_000).toISOString(), bloqueado: false };
    expect((await chamar("a-montagem")).status).toBe(200);
  });

  it("assinatura vencida: 403", async () => {
    conta = { acesso: "pendente", acesso_ate: new Date(Date.now() - 1000).toISOString(), bloqueado: false };
    const r = await chamar("a-montagem");
    expect(r.status).toBe(403);
    expect(assinados).toHaveLength(0);
  });

  it("cobrança ligada e conta pendente: 403, nenhum link gerado", async () => {
    conta = { acesso: "pendente", bloqueado: false };
    const r = await chamar("a-montagem");
    expect(r.status).toBe(403);
    expect(assinados).toHaveLength(0);
  });

  it("cobrança desligada: conta pendente baixa", async () => {
    config = [{ chave: "cobranca_ativa", valor: false }];
    conta = { acesso: "pendente", bloqueado: false };
    expect((await chamar("a-montagem")).status).toBe(200);
  });

  it("conta bloqueada nunca baixa, mesmo paga", async () => {
    conta = { acesso: "liberado", bloqueado: true };
    const r = await chamar("a-montagem");
    expect(r.status).toBe(403);
    expect(assinados).toHaveLength(0);
  });

  it("sem sessão vai para o login", async () => {
    usuario = null;
    const r = await chamar("a-montagem");
    expect(r.headers.get("location")).toContain("/login");
    expect(assinados).toHaveLength(0);
  });

  it("material que não existe: 404, sem tocar no Storage", async () => {
    const r = await chamar("../../segredo");
    expect(r.status).toBe(404);
    expect(assinados).toHaveLength(0);
  });

  it("teste grátis (acesso valendo, nenhum pagamento ainda): 403, nenhum link gerado", async () => {
    conta = { acesso: "pendente", acesso_ate: new Date(Date.now() + 3 * 86_400_000).toISOString(), bloqueado: false };
    pagos = 0;
    const r = await chamar("a-montagem");
    expect(r.status).toBe(403);
    expect((await r.json()).erro).toMatch(/1º pagamento/);
    expect(assinados).toHaveLength(0);
  });

  it("depois do 1º pagamento baixa", async () => {
    conta = { acesso: "pendente", acesso_ate: new Date(Date.now() + 30 * 86_400_000).toISOString(), bloqueado: false };
    pagos = 1;
    const r = await chamar("a-montagem");
    expect(r.status).toBe(200);
  });
});
