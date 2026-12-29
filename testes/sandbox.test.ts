import { afterAll, describe, expect, it } from "vitest";
import {
  adiarAssinatura, assinaturasVivas, cancelarAssinaturaAsaas, criarAssinaturaCartao, criarClienteAsaas,
  datasDaAssinatura, somarDiasData, vencimento, type ConfigAsaas,
} from "@/lib/asaas";
import { AsaasDeMentira } from "./asaas";

/**
 * O MESMO código do app contra o Asaas de teste. Só roda quando pedido:
 *
 *   ASAAS_SANDBOX_KEY='$aact_hmlg_...' npx vitest run testes/sandbox
 *
 * Trava: chave que não seja de sandbox é recusada antes de qualquer chamada, e
 * o endereço é fixo. Cartões e documento fictícios, os da documentação do Asaas.
 * ("simulado" roda contra o Asaas de mentira, só para conferir este arquivo.)
 */
const chave = process.env.ASAAS_SANDBOX_KEY ?? "";
const simulado = chave === "simulado";
const APROVA = "4539656048392220";
const RECUSA = "4916561358240741";
const REF = crypto.randomUUID();

describe.skipIf(!chave)("Asaas sandbox", () => {
  if (chave && !simulado && !chave.startsWith("$aact_hmlg_")) {
    throw new Error("ASAAS_SANDBOX_KEY não é de sandbox ($aact_hmlg_). Nada foi chamado.");
  }
  const falso = new AsaasDeMentira();
  const URL_SANDBOX = "https://api-sandbox.asaas.com/v3";
  const cfg: ConfigAsaas = {
    apiKey: simulado ? "$aact_hmlg_simulado" : chave,
    ambiente: "sandbox",
    url: URL_SANDBOX,
    ...(simulado ? { fetch: falso.fetch as unknown as typeof fetch } : {}),
  };
  const api = async (metodo: string, caminho: string) => {
    const r = await (cfg.fetch ?? fetch)(`${URL_SANDBOX}${caminho}`, {
      method: metodo, headers: { access_token: cfg.apiKey, "User-Agent": "locus-calculadora-cmv", "Content-Type": "application/json" },
    });
    return { status: r.status, corpo: (await r.json().catch(() => ({}))) as Record<string, unknown> };
  };
  const cobrancas = async (sub: string) =>
    ((await api("GET", `/subscriptions/${sub}/payments?limit=100`)).corpo.data ?? []) as { id: string; status: string; dueDate: string; value: number }[];

  let cliente = "";
  const novoCliente = async () =>
    (cliente ||= (await criarClienteAsaas(cfg, { nome: "Teste da Calculadora", email: "teste@exemplo-teste.invalid", documento: "11144477735", telefone: "11987654321", referencia: REF })).id);
  const assinar = async (dias: number, numero = APROVA) =>
    criarAssinaturaCartao(cfg, {
      clienteId: await novoCliente(), valor: 19.9, proximaCobranca: vencimento(new Date(), dias),
      descricao: "Teste automático", referencia: REF, ip: "200.1.2.3",
      cartao: { nome: "Cliente Teste", numero, mes: "12", ano: "2030", cvv: "123" },
      titular: { nome: "Cliente Teste", email: "teste@exemplo-teste.invalid", documento: "11144477735", cep: "01310100", numeroEndereco: "1", telefone: "11987654321" },
    });

  afterAll(async () => {
    if (cliente) for (const s of await assinaturasVivas(cfg, cliente, REF)) await cancelarAssinaturaAsaas(cfg, s);
  }, 120_000);

  for (const dias of [7, 30]) {
    it(`${dias} dias grátis: nada cobrado hoje, R$ 19,90 na data prometida`, async () => {
      const s = await assinar(dias);
      const cs = await cobrancas(s.id);
      const alvo = vencimento(new Date(), dias);
      expect(cs.every((c) => c.status === "PENDING")).toBe(true);
      expect([...cs.map((c) => c.dueDate), ...(cs.length ? [] : [s.nextDueDate])].sort()[0]).toBe(alvo);
      expect(cs.every((c) => c.value === 19.9)).toBe(true);
      await cancelarAssinaturaAsaas(cfg, s.id);
    }, 200_000);
  }

  it("+15 dias: a cobrança e a próxima mudam, continua no cartão, e repetir não muda de novo", async () => {
    const s = await assinar(7);
    const antes = await datasDaAssinatura(cfg, s.id);
    const nova = await adiarAssinatura(cfg, s.id, 15, antes);
    expect(nova).toBe(somarDiasData(vencimento(new Date(), 7), 15));
    expect(await adiarAssinatura(cfg, s.id, 15, antes)).toBe(nova);
    const [c] = await cobrancas(s.id);
    if (c) {
      // Confirma a cobrança adiada (só existe no sandbox). NÃO prova que o cartão
      // é debitado sozinho no dia: isso se confere no painel, na data.
      const r = await api("POST", `/sandbox/payment/${c.id}/confirm`);
      expect(r.status).toBe(200);
      expect((await cobrancas(s.id)).find((x) => x.id === c.id)?.status).toMatch(/CONFIRMED|RECEIVED/);
    }
    await cancelarAssinaturaAsaas(cfg, s.id);
  }, 300_000);

  it("cancelar no teste: não sobra cobrança em aberto; cancelar de novo não dá erro", async () => {
    const s = await assinar(7);
    await cancelarAssinaturaAsaas(cfg, s.id);
    await cancelarAssinaturaAsaas(cfg, s.id);
    expect(await assinaturasVivas(cfg, cliente, REF)).not.toContain(s.id);
    expect((await cobrancas(s.id)).filter((c) => c.status === "PENDING")).toEqual([]);
  }, 200_000);

  it("cartão recusado: não fica assinatura viva", async () => {
    await expect(assinar(0, RECUSA)).rejects.toThrow();
    expect(await assinaturasVivas(cfg, cliente, REF)).toEqual([]);
  }, 200_000);
});
