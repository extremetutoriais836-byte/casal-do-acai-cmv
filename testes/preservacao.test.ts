import { readFileSync } from "node:fs";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { clienteDe, novoBanco, rodar, SQL_DA_ETAPA_1, SQL_EM_PRODUCAO } from "./banco";
import { AsaasDeMentira } from "./asaas";

/**
 * PRESERVAÇÃO: publicar a Etapa 1 não muda nada para quem já é cliente.
 * Banco com o SQL de produção, os seis perfis dentro, e as rotas de verdade.
 */

type Linha = Record<string, unknown>;
const DIA = 86_400_000;
const daqui = (dias: number) => new Date(Date.now() + dias * DIA).toISOString();
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const PAGANTE = id(1), TESTE = id(2), CORTESIA = id(3), EXPIRADO = id(4), DA_BASE = id(5), EXTERNO = id(6);
const AVULSO = id(7), SEM_PRAZO = id(8), ADMIN = id(9);

let pg: PGlite;
let asaas: AsaasDeMentira;
let sessao: string | null = null;

vi.mock("@/lib/supabaseAdmin", () => ({ getSupabaseAdmin: () => clienteDe(pg) }));
vi.mock("@/lib/supabaseServer", () => ({
  getSupabaseServer: async () => ({
    auth: { getUser: async () => ({ data: { user: sessao ? { id: sessao, email: "conta@exemplo-teste.invalid" } : null } }) },
  }),
}));
vi.mock("@/lib/adminSessao", () => ({ adminDaSessao: async () => ({ id: ADMIN, email: "adm@exemplo-teste.invalid" }) }));

const checkout = (await import("@/app/api/checkout/route")).POST;
const webhook = (await import("@/app/api/webhooks/asaas/route")).POST;
const cancelar = (await import("@/app/api/assinatura/cancelar/route")).POST;
const darDias = (await import("@/app/api/admin/dias/route")).POST;
const mudarConta = (await import("@/app/api/admin/route")).POST;
const criarLink = (await import("@/app/api/admin/links/route")).POST;
const oferta = (await import("@/app/api/oferta/route")).GET;

const pedido = (corpo: unknown, cab: Record<string, string> = {}) =>
  new Request("http://x/api", { method: "POST", headers: { "content-type": "application/json", ...cab }, body: JSON.stringify(corpo) });
const ler = async (r: Response) => ({ status: r.status, ...((await r.json()) as Linha) }) as Linha;

/** CPF de teste válido, um por conta. */
function cpf(n: number): string {
  const b = String(123456780 + n).split("").map(Number);
  const dv = (x: number[]) => { const s = x.reduce((a, d, i) => a + d * (x.length + 1 - i), 0) % 11; return s < 2 ? 0 : 11 - s; };
  const d1 = dv(b);
  return [...b, d1, dv([...b, d1])].join("");
}
async function assinar(conta: string, vista?: { dias: number; valor: number }) {
  sessao = conta;
  return ler(await checkout(pedido({
    cartao: { nome: "Cliente Teste", numero: "4111 1111 1111 1111", validade: "12/30", cvv: "123" },
    titular: { documento: cpf(Number(conta.slice(-1))), cep: "01310-100", numeroEndereco: "1", telefone: "11987654321" },
    ...(vista ? { oferta: vista } : {}),
  })));
}
const aviso = async (evento: string, idEvento: string, payment: Linha) =>
  ler(await webhook(pedido({ id: idEvento, event: evento, payment }, { "asaas-access-token": "token-de-teste" })));
const conceder = async (restauranteId: string, dias: number, chave: string = crypto.randomUUID()) =>
  ler(await darDias(pedido({ restauranteId, dias, chave, motivo: "cliente da base" })));

const uma = async <T = Linha>(sql: string, args: unknown[] = []) => (await pg.query<T>(sql, args)).rows[0];
const conta = async (c: string) =>
  (await uma<{ j: Linha }>("select to_jsonb(r) j from public.restaurantes r where id = $1", [c])).j;
const emDias = (iso: unknown) => Math.round((Date.parse(String(iso)) - Date.now()) / DIA);
/** Só o que a regra manda preservar. */
const retrato = async (c: string) => {
  const r = await conta(c);
  return Object.fromEntries(
    ["acesso", "acesso_ate", "teste_ate", "assinatura_status", "asaas_assinatura_id", "asaas_customer_id", "cartao_final", "bloqueado"].map((k) => [k, r[k]])
  );
};
/** Tudo o que existe nas tabelas de cliente, coluna a coluna, como está. */
async function fotografia(colunas?: Map<string, string[]>) {
  const tabelas = ["restaurantes", "compras", "eventos_webhook", "insumos", "fichas_tecnicas", "ingredientes_ficha", "custos_fixos", "config_app", "templates_ficha"];
  const cols = colunas ?? new Map<string, string[]>();
  const foto: Record<string, string> = {};
  for (const t of tabelas) {
    if (!cols.has(t)) {
      const { rows } = await pg.query<{ c: string }>(
        "select column_name c from information_schema.columns where table_schema='public' and table_name=$1 order by ordinal_position", [t]);
      cols.set(t, rows.map((r) => r.c));
    }
    const lista = cols.get(t)!.map((c) => `"${c}"`).join(",");
    foto[t] = JSON.stringify((await pg.query(`select ${lista} from public."${t}" order by 1`)).rows);
  }
  return { foto, cols };
}

async function povoar() {
  await pg.exec("truncate public.restaurantes, public.compras, public.eventos_webhook cascade");
  await pg.exec("update public.config_app set valor='true' where chave='cobranca_ativa'; update public.config_app set valor='19.9' where chave='preco_renovacao'; update public.config_app set valor='7' where chave='dias_teste'");
  const por = async (c: string, d: Linha) => {
    const k = Object.keys(d);
    await pg.query(`insert into public.restaurantes (id, nome, ${k.join(",")}) values ('${c}', 'Loja ${c.slice(-1)}', ${k.map((_, i) => `$${i + 1}`).join(",")})`, Object.values(d));
  };
  // 1. Pagante ativo: assinatura no cartão, próxima cobrança em 11 dias.
  await por(PAGANTE, { acesso: "pendente", acesso_ate: daqui(12), teste_ate: daqui(-20), assinatura_status: "ativa", asaas_assinatura_id: "sub_pag", asaas_customer_id: "cus_pag", cartao_final: "1111" });
  // 2. Teste de 7 dias, no 3º dia.
  await por(TESTE, { acesso: "pendente", acesso_ate: daqui(5), teste_ate: daqui(4), assinatura_status: "teste", asaas_assinatura_id: "sub_tes", asaas_customer_id: "cus_tes", cartao_final: "2222" });
  // 3. Cortesia com dias restantes, sem cartão.
  await por(CORTESIA, { acesso: "pendente", acesso_ate: daqui(120), acesso_liberado_em: daqui(0), asaas_customer_id: "cus_cor" });
  // 4. Já pagou, acabou, não renovou.
  await por(EXPIRADO, { acesso: "pendente", acesso_ate: daqui(-10), assinatura_status: "cancelada", teste_ate: daqui(-50), asaas_assinatura_id: "sub_velha", asaas_customer_id: "cus_exp" });
  // 7. Pagou o mês avulso (sem assinatura) e ainda tem 7 dias.
  await por(AVULSO, { acesso: "pendente", acesso_ate: daqui(7), asaas_customer_id: "cus_avu" });
  // 8. Cortesia sem prazo.
  await por(SEM_PRAZO, { acesso: "liberado" });
  for (const [c, p, v] of [[PAGANTE, "pay_pag", 19.9], [EXPIRADO, "pay_exp", 19.9], [AVULSO, "pay_avu", 49.9]] as const) {
    await pg.query("insert into public.compras (restaurante_id, asaas_payment_id, valor, status, tipo) values ($1,$2,$3,'CONFIRMED','primeira')", [c, p, v]);
  }
  await pg.exec("insert into public.eventos_webhook (event_id) values ('evt_antigo')");
  const ins = await uma<{ id: string }>(`insert into public.insumos (restaurante_id, nome, preco_pago, quantidade_embalagem, unidade_medida) values ('${PAGANTE}','Açaí',98,10,'kg') returning id`);
  const fic = await uma<{ id: string }>(`insert into public.fichas_tecnicas (restaurante_id, nome_prato, preco_venda) values ('${PAGANTE}','Copo 500',20.9) returning id`);
  await pg.query("insert into public.ingredientes_ficha (ficha_tecnica_id, insumo_id, quantidade_utilizada) values ($1,$2,0.28)", [fic.id, ins.id]);

  asaas = new AsaasDeMentira();
  const data = (d: number) => daqui(d).slice(0, 10);
  asaas.assinaturas = [
    { id: "sub_pag", customer: "cus_pag", externalReference: PAGANTE, value: 19.9, nextDueDate: data(42), status: "ACTIVE" },
    { id: "sub_tes", customer: "cus_tes", externalReference: TESTE, value: 19.9, nextDueDate: data(34), status: "ACTIVE" },
  ];
  asaas.mensalidades = [
    { id: "pay_prox", subscription: "sub_pag", customer: "cus_pag", value: 19.9, dueDate: data(11), status: "PENDING", billingType: "CREDIT_CARD" },
    { id: "pay_1a", subscription: "sub_tes", customer: "cus_tes", value: 19.9, dueDate: data(4), status: "PENDING", billingType: "CREDIT_CARD" },
  ];
}
const novaConta = (c: string, link: string | null = null) =>
  pg.exec(`set role authenticated; select set_config('request.uid','${c}',false);
    insert into public.restaurantes (id, nome${link ? ", link_teste" : ""}) values ('${c}','Nova'${link ? `,'${link}'` : ""});
    reset role; select set_config('request.uid','',false)`);

beforeAll(async () => {
  process.env.ASAAS_API_KEY = "$aact_hmlg_teste";
  process.env.ASAAS_WEBHOOK_TOKEN = "token-de-teste";
  pg = await novoBanco(SQL_EM_PRODUCAO);
}, 60_000);
afterEach(() => vi.unstubAllGlobals());

describe("a migração da Etapa 1", () => {
  it("rodada DUAS vezes: nenhuma linha de cliente muda, nada é duplicado e o Asaas não é chamado", async () => {
    await povoar();
    vi.stubGlobal("fetch", asaas.fetch);
    const { foto: antes, cols } = await fotografia();
    // O mesmo arquivo que se roda à mão no Supabase, antes e depois.
    const auditar = async () => JSON.stringify((await pg.exec(readFileSync("auditoria_preservacao.sql", "utf8"))).map((r) => r.rows));
    const auditoria = await auditar();
    expect(auditoria).toContain("sub_pag");
    await rodar(pg, SQL_DA_ETAPA_1);
    expect(await auditar()).toBe(auditoria);
    const { foto: depois } = await fotografia(cols);
    expect(depois).toEqual(antes);
    await rodar(pg, SQL_DA_ETAPA_1);
    const { foto: deNovo } = await fotografia(cols);
    expect(deNovo).toEqual(antes);
    expect((await uma<{ n: number }>("select count(*)::int n from public.dias_extras")).n).toBe(0);
    expect((await uma<{ n: number }>("select count(*)::int n from public.links_teste")).n).toBe(0);
    expect((await uma<{ n: number }>("select count(*)::int n from public.restaurantes where link_teste is not null or feedback_pendente or checkout_desde is not null")).n).toBe(0);
    expect(asaas.chamadas).toEqual([]);
  }, 60_000);
});

describe("os seis perfis, com o app novo", () => {
  beforeEach(async () => {
    await pg.exec("truncate public.dias_extras, public.links_teste, public.limites_cartao cascade");
    await povoar();
    vi.stubGlobal("fetch", asaas.fetch);
  });

  it("1. pagante ativo: não assina de novo, e a renovação soma 1 mês uma vez só", async () => {
    const antes = await retrato(PAGANTE);
    expect((await assinar(PAGANTE)).status).toBe(409);
    expect(await retrato(PAGANTE)).toEqual(antes);
    expect(asaas.chamadas).toEqual([]);

    const p = { id: "pay_prox", customer: "cus_pag", subscription: "sub_pag", value: 19.9 };
    await aviso("PAYMENT_CONFIRMED", "e1", { ...p, status: "CONFIRMED" });
    const ate = (await conta(PAGANTE)).acesso_ate;
    expect(emDias(ate)).toBeGreaterThanOrEqual(12 + 28);
    expect(emDias(ate)).toBeLessThanOrEqual(12 + 31);
    // O mesmo aviso de novo, e o "recebido" que chega dias depois.
    expect((await aviso("PAYMENT_CONFIRMED", "e1", { ...p, status: "CONFIRMED" })).duplicado).toBe(true);
    await aviso("PAYMENT_RECEIVED", "e2", { ...p, status: "RECEIVED" });
    const depois = await conta(PAGANTE);
    expect(depois.acesso_ate).toBe(ate);
    expect(depois.asaas_assinatura_id).toBe("sub_pag");
    expect((await uma<{ n: number }>("select count(*)::int n from public.compras where restaurante_id=$1", [PAGANTE])).n).toBe(2);
  });

  it("2. teste de 7 dias em andamento: mudar a oferta para 30 não mexe na data nem na cobrança", async () => {
    const antes = await retrato(TESTE);
    const cobranca = asaas.mensalidades.find((m) => m.id === "pay_1a")!.dueDate;
    await pg.exec("update public.config_app set valor='30' where chave='dias_teste'");
    expect((await assinar(TESTE)).status).toBe(409);
    expect(await retrato(TESTE)).toEqual(antes);
    expect(asaas.mensalidades.find((m) => m.id === "pay_1a")!.dueDate).toBe(cobranca);

    // Cancela no meio do teste: nada é cobrado e ele usa até o fim dos 7 dias.
    sessao = TESTE;
    await cancelar();
    const c = await conta(TESTE);
    expect(c.assinatura_status).toBe("cancelada");
    expect(c.acesso_ate).toBe(antes.teste_ate);
    expect(asaas.emAberto().some((m) => m.subscription === "sub_tes")).toBe(false);
  });

  it("3. cortesia com 120 dias: o cartão só é cobrado depois deles, e os 7 dias não se somam", async () => {
    const antes = await conta(CORTESIA);
    const r = await assinar(CORTESIA, { dias: 120, valor: 19.9 });
    expect(r).toMatchObject({ status: 200, teste: true, valor: 19.9 });
    const m = asaas.emAberto().find((x) => x.customer === "cus_cor")!;
    expect(m.value).toBe(19.9);
    expect(m.dueDate).toBe(r.primeiraCobranca);
    expect(m.dueDate >= String(antes.acesso_ate).slice(0, 10)).toBe(true);
    expect(emDias(m.dueDate)).toBeLessThanOrEqual(120);
    expect(Date.parse(String((await conta(CORTESIA)).acesso_ate))).toBeGreaterThanOrEqual(Date.parse(String(antes.acesso_ate)));
  });

  it("4. acesso expirado: sem novo teste; cobra na hora, encerra nada a mais e só libera com o pagamento", async () => {
    const antes = await retrato(EXPIRADO);
    const r = await assinar(EXPIRADO, { dias: 0, valor: 19.9 });
    expect(r).toMatchObject({ status: 200, cobrando: true });
    expect((await conta(EXPIRADO)).acesso_ate).toBe(antes.acesso_ate);
    expect(asaas.vivas().filter((s) => s.customer === "cus_exp")).toHaveLength(1);
    const m = asaas.emAberto().find((x) => x.customer === "cus_exp")!;
    await aviso("PAYMENT_CONFIRMED", "e4", { id: m.id, customer: "cus_exp", subscription: m.subscription, value: 19.9, status: "CONFIRMED" });
    expect(emDias((await conta(EXPIRADO)).acesso_ate)).toBeGreaterThanOrEqual(28);
  });

  it("5a. cliente da base por link identificado: 30 dias na tela, no app e no Asaas", async () => {
    const l = await ler(await criarLink(pedido({ codigo: "base-locus", nome: "Base", dias: 30, limiteUsos: 50, expiraEm: daqui(60).slice(0, 10) })));
    expect(l.status).toBe(200);
    await novaConta(DA_BASE, "base-locus");
    const o = await ler(await oferta(new Request("http://x/api/oferta?convite=base-locus")));
    expect(o).toMatchObject({ dias: 30, mensalidade: 19.9 });
    const r = await assinar(DA_BASE, { dias: 30, valor: 19.9 });
    expect(r).toMatchObject({ status: 200, teste: true });
    const c = await conta(DA_BASE);
    expect(emDias(c.teste_ate)).toBe(30);
    expect(emDias(c.acesso_ate)).toBe(31);
    expect(asaas.emAberto().find((x) => x.customer === c.asaas_customer_id)).toMatchObject({ dueDate: r.primeiraCobranca, value: 19.9 });
  });

  it("5b. cliente da base por concessão individual: 30 dias, sem somar os 7 depois", async () => {
    await novaConta(DA_BASE);
    await conceder(DA_BASE, 30);
    expect(emDias((await conta(DA_BASE)).acesso_ate)).toBe(30);
    await assinar(DA_BASE, { dias: 30, valor: 19.9 });
    expect(emDias((await conta(DA_BASE)).teste_ate)).toBe(30);
  });

  it("6. novo cliente externo: 7 dias e R$ 19,90, mesmo existindo link de 30", async () => {
    await criarLink(pedido({ codigo: "base-locus", nome: "Base", dias: 30, limiteUsos: 50, expiraEm: daqui(60).slice(0, 10) }));
    await novaConta(EXTERNO);
    expect(await ler(await oferta(new Request("http://x/api/oferta")))).toMatchObject({ dias: 7, mensalidade: 19.9 });
    const r = await assinar(EXTERNO, { dias: 7, valor: 19.9 });
    expect(r).toMatchObject({ status: 200, teste: true, valor: 19.9 });
    const c = await conta(EXTERNO);
    expect(emDias(c.teste_ate)).toBe(7);
    expect(asaas.emAberto().find((x) => x.customer === c.asaas_customer_id)).toMatchObject({ dueDate: r.primeiraCobranca, value: 19.9 });
  });

  it("mês avulso pago com 7 dias restantes: ativar a renovação não cobra antes de acabar", async () => {
    const antes = await conta(AVULSO);
    const r = await assinar(AVULSO, { dias: 7, valor: 19.9 });
    expect(r).toMatchObject({ status: 200, agendada: true });
    const m = asaas.emAberto().find((x) => x.customer === "cus_avu")!;
    expect(m.dueDate >= String(antes.acesso_ate).slice(0, 10)).toBe(true);
    const c = await conta(AVULSO);
    expect(c.teste_ate).toBeNull(); // não virou teste grátis
    expect(c.assinatura_status).toBe("ativa");
  });

  it("mês avulso: o 'recebido' do pagamento antigo, um mês depois, não dá outro mês", async () => {
    const antes = await retrato(AVULSO);
    await aviso("PAYMENT_RECEIVED", "e7", { id: "pay_avu", customer: "cus_avu", value: 49.9, status: "RECEIVED" });
    expect(await retrato(AVULSO)).toEqual(antes);
  });

  it("cortesia sem prazo: segue igual, sem cartão e sem dias", async () => {
    const antes = await retrato(SEM_PRAZO);
    expect((await assinar(SEM_PRAZO)).liberado).toBe(true);
    expect((await conceder(SEM_PRAZO, 30)).status).toBe(409);
    expect(await retrato(SEM_PRAZO)).toEqual(antes);
    expect(asaas.chamadas).toEqual([]);
  });
});

describe("dar dias a um cliente", () => {
  beforeEach(async () => {
    await pg.exec("truncate public.dias_extras cascade");
    await povoar();
    vi.stubGlobal("fetch", asaas.fetch);
  });
  const cobranca = (i: string) => asaas.mensalidades.find((m) => m.id === i)!.dueDate;
  const mais = (d: string, n: number) => new Date(Date.parse(d) + n * DIA).toISOString().slice(0, 10);

  it("no teste: acesso, fim do teste e cobrança andam juntos", async () => {
    const [antes, c0] = [await conta(TESTE), cobranca("pay_1a")];
    const r = await conceder(TESTE, 15);
    expect(r).toMatchObject({ status: 200, novaCobranca: mais(c0, 15) });
    const c = await conta(TESTE);
    expect(emDias(c.acesso_ate) - emDias(antes.acesso_ate)).toBe(15);
    expect(emDias(c.teste_ate) - emDias(antes.teste_ate)).toBe(15);
    expect(cobranca("pay_1a")).toBe(mais(c0, 15));
  });

  it("a mesma concessão enviada duas vezes: os dias entram uma vez", async () => {
    const c0 = cobranca("pay_prox");
    const k = crypto.randomUUID();
    const [a, b] = [await conceder(PAGANTE, 30, k), await conceder(PAGANTE, 30, k)];
    expect(b).toMatchObject({ status: 200, repetido: true, acessoAte: a.acessoAte });
    expect(emDias((await conta(PAGANTE)).acesso_ate)).toBe(42);
    expect(cobranca("pay_prox")).toBe(mais(c0, 30));
  });

  it("dois cliques ao mesmo tempo, com chaves diferentes: só um passa", async () => {
    const rs = await Promise.all([conceder(PAGANTE, 30), conceder(PAGANTE, 30)]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(emDias((await conta(PAGANTE)).acesso_ate)).toBe(42);
  });

  it("o Asaas recusa mudar a data: nada muda em lugar nenhum", async () => {
    asaas.recusaMudarData = true;
    const [antes, c0] = [await retrato(PAGANTE), cobranca("pay_prox")];
    const r = await conceder(PAGANTE, 30);
    expect(r.status).toBe(502);
    expect(await retrato(PAGANTE)).toEqual(antes);
    expect(cobranca("pay_prox")).toBe(c0);
    asaas.recusaMudarData = false;
    expect((await conceder(PAGANTE, 30)).status).toBe(200); // e dá para tentar de novo
  });

  it("o Asaas muda a data mas não responde: a retomada conclui sem empurrar duas vezes", async () => {
    asaas.semRespostaAoMudar = 2; // cai ao mudar e ao tentar devolver
    const c0 = cobranca("pay_prox");
    const k = crypto.randomUUID();
    expect((await conceder(PAGANTE, 30, k)).status).toBe(504);
    expect(emDias((await conta(PAGANTE)).acesso_ate)).toBe(12);
    expect((await conceder(PAGANTE, 30, k)).status).toBe(409); // cedo demais
    const outra = await conceder(PAGANTE, 7);
    expect(outra).toMatchObject({ status: 409, pendente: { chave: k, dias: 30 } });
    await pg.exec("update public.dias_extras set criado_em = now() - interval '6 minutes'");
    expect((await conceder(PAGANTE, 30, k)).status).toBe(200);
    expect(emDias((await conta(PAGANTE)).acesso_ate)).toBe(42);
    expect(cobranca("pay_prox")).toBe(mais(c0, 30));
  });

  it('com cartão, "+1 mês" e cortesia são recusados: a cobrança sairia na data antiga', async () => {
    const antes = await retrato(PAGANTE);
    expect((await ler(await mudarConta(pedido({ restauranteId: PAGANTE, maisUmMes: true })))).status).toBe(409);
    expect((await ler(await mudarConta(pedido({ restauranteId: PAGANTE, acesso: "liberado" })))).status).toBe(409);
    expect(await retrato(PAGANTE)).toEqual(antes);
    expect((await ler(await mudarConta(pedido({ restauranteId: PAGANTE, bloqueado: true })))).aviso).toMatch(/continua sendo cobrado/);
  });

  it("link com mais dias que o padrão exige limite e validade", async () => {
    expect((await ler(await criarLink(pedido({ codigo: "aberto", nome: "x", dias: 30 })))).status).toBe(400);
  });
});

describe("avisos do Asaas", () => {
  beforeEach(async () => { await povoar(); vi.stubGlobal("fetch", asaas.fetch); });
  const p = { id: "pay_1a", customer: "cus_tes", subscription: "sub_tes", value: 19.9 };

  it("confirmado e recebido AO MESMO TEMPO: 1 mês, não 2", async () => {
    await Promise.all([
      aviso("PAYMENT_CONFIRMED", "a1", { ...p, status: "CONFIRMED" }),
      aviso("PAYMENT_RECEIVED", "a2", { ...p, status: "RECEIVED" }),
      aviso("PAYMENT_CONFIRMED", "a1", { ...p, status: "CONFIRMED" }),
    ]);
    const c = await conta(TESTE);
    expect(emDias(c.acesso_ate)).toBeLessThanOrEqual(5 + 31);
    expect(emDias(c.acesso_ate)).toBeGreaterThanOrEqual(5 + 28);
    expect(c.assinatura_status).toBe("ativa");
  });

  it("falha no meio: nada fica pela metade, e o reenvio dá o mês", async () => {
    await pg.exec(`create function public.quebra() returns trigger language plpgsql as $$ begin raise exception 'caiu'; end $$;
      create trigger quebra before update on public.restaurantes for each row execute function public.quebra()`);
    const antes = await retrato(TESTE);
    expect((await aviso("PAYMENT_CONFIRMED", "b1", { ...p, status: "CONFIRMED" })).status).toBe(500);
    await pg.exec("drop trigger quebra on public.restaurantes; drop function public.quebra()");
    expect(await retrato(TESTE)).toEqual(antes);
    expect(await uma("select 1 from public.compras where asaas_payment_id='pay_1a'")).toBeUndefined();
    await aviso("PAYMENT_CONFIRMED", "b1", { ...p, status: "CONFIRMED" });
    expect(emDias((await conta(TESTE)).acesso_ate)).toBeGreaterThanOrEqual(5 + 28);
  });

  it("estorno tira só o mês que aquele pagamento deu; 'confirmado' atrasado não o devolve", async () => {
    const antes = emDias((await conta(TESTE)).acesso_ate);
    await aviso("PAYMENT_CONFIRMED", "c1", { ...p, status: "CONFIRMED" });
    await aviso("PAYMENT_REFUNDED", "c2", { ...p, status: "REFUNDED" });
    await aviso("PAYMENT_RECEIVED", "c3", { ...p, status: "RECEIVED" });
    expect(Math.abs(emDias((await conta(TESTE)).acesso_ate) - antes)).toBeLessThanOrEqual(3);
  });

  it("estorno de cobrança que nunca deu mês não tira nada", async () => {
    const antes = await retrato(PAGANTE);
    await aviso("PAYMENT_REFUNDED", "d1", { id: "pay_outra", customer: "cus_pag", value: 500, status: "REFUNDED" });
    expect(await retrato(PAGANTE)).toEqual(antes);
  });

  it("31/01 + 1 mês cai no último dia de fevereiro", async () => {
    await pg.query("update public.restaurantes set acesso_ate='2099-01-31T15:00:00Z' where id=$1", [TESTE]);
    await aviso("PAYMENT_CONFIRMED", "f1", { ...p, status: "CONFIRMED" });
    expect(new Date(String((await conta(TESTE)).acesso_ate)).toISOString()).toBe("2099-02-28T15:00:00.000Z");
  });

  it("cobrança de outro serviço da mesma conta Asaas não mexe em ninguém", async () => {
    const { foto, cols } = await fotografia();
    expect((await aviso("PAYMENT_RECEIVED", "g1", { id: "pay_gestao", customer: "cus_outro", value: 900, status: "RECEIVED" })).status).toBe(200);
    expect((await fotografia(cols)).foto.restaurantes).toBe(foto.restaurantes);
  });
});

describe("o navegador não alcança as funções novas", () => {
  it("lojista não se dá dias nem registra pagamento", async () => {
    const tentar = async (sql: string) => {
      await pg.exec(`set role authenticated; select set_config('request.uid','${TESTE}',false)`);
      try { await pg.query(sql); return "passou"; } catch (e) { return (e as Error).message; }
      finally { await pg.exec("reset role; select set_config('request.uid','',false)"); }
    };
    expect(await tentar(`select public.aplicar_dias('${crypto.randomUUID()}')`)).toMatch(/permission denied/);
    expect(await tentar(`select public.registrar_pagamento('e','p','${TESTE}',null,null,'CONFIRMED',1,null,'liberar')`)).toMatch(/permission denied/);
    expect(await tentar("select * from public.dias_extras")).toMatch(/permission denied/);
  });
});
