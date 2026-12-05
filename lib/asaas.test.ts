import { describe, it, expect } from "vitest";
import {
  criarClienteAsaas,
  criarCobrancaAsaas,
  decidirAcao,
  ErroAsaas,
  interpretarEvento,
  telefoneParaAsaas,
  tokenConfere,
  traduzErroAsaas,
  urlBaseAsaas,
  normalizarAmbiente,
  limparChaveAsaas,
  ambienteDaChave,
  diagnosticarAsaas,
  vencimento,
} from "./asaas";
import { cnpjValido, cpfValido, documentoValido, mascaraDocumento } from "./format";

/**
 * O webhook decide quem tem acesso ao produto pago. Os testes travam as
 * decisões: o que libera, o que revoga, o que não pode desfazer um estorno,
 * e que um token errado nunca passa.
 */

const ID = "7308c5a5-4cca-46f5-84d4-142e4f9ac378";

function corpo(evento: string, extra: Record<string, unknown> = {}) {
  return {
    id: "evt_abc&123",
    event: evento,
    payment: {
      id: "pay_123",
      customer: "cus_9",
      value: 97,
      status: evento === "PAYMENT_REFUNDED" ? "REFUNDED" : "CONFIRMED",
      invoiceUrl: "https://www.asaas.com/i/123",
      externalReference: ID,
      ...extra,
    },
  };
}

describe("tokenConfere", () => {
  it("aceita o token certo", () => expect(tokenConfere("segredo-123", "segredo-123")).toBe(true));
  it("recusa token errado do mesmo tamanho", () =>
    expect(tokenConfere("segredo-124", "segredo-123")).toBe(false));
  it("recusa token de outro tamanho", () => expect(tokenConfere("seg", "segredo-123")).toBe(false));
  it("recusa ausente ou vazio", () => {
    expect(tokenConfere(null, "segredo")).toBe(false);
    expect(tokenConfere("", "segredo")).toBe(false);
    expect(tokenConfere("x", "")).toBe(false);
  });
});

describe("interpretarEvento", () => {
  it("pagamento confirmado libera a conta da referência", () => {
    const e = interpretarEvento(corpo("PAYMENT_CONFIRMED"))!;
    expect(e.acao).toBe("liberar");
    expect(e.restauranteId).toBe(ID);
    expect(e.pagamentoId).toBe("pay_123");
    expect(e.valor).toBe(97);
    expect(e.eventId).toBe("evt_abc&123");
  });

  it("pagamento recebido também libera (Pix e boleto chegam assim)", () => {
    expect(interpretarEvento(corpo("PAYMENT_RECEIVED"))!.acao).toBe("liberar");
  });

  it("estorno revoga", () => {
    expect(interpretarEvento(corpo("PAYMENT_REFUNDED"))!.acao).toBe("revogar");
  });

  it("os outros eventos só ficam registrados", () => {
    for (const ev of ["PAYMENT_CREATED", "PAYMENT_OVERDUE", "PAYMENT_UPDATED", "PAYMENT_CHARGEBACK_REQUESTED"]) {
      expect(interpretarEvento(corpo(ev))!.acao).toBe("registrar");
    }
  });

  it("referência que não é id de conta não libera ninguém", () => {
    const e = interpretarEvento(corpo("PAYMENT_CONFIRMED", { externalReference: "pedido-42" }))!;
    expect(e.restauranteId).toBeNull();
  });

  it("sem id de evento, monta a chave com pagamento + evento", () => {
    const c = corpo("PAYMENT_RECEIVED") as Record<string, unknown>;
    delete c.id;
    expect(interpretarEvento(c)!.eventId).toBe("pay_123:PAYMENT_RECEIVED");
  });

  it("corpo que não é evento de cobrança é ignorado", () => {
    expect(interpretarEvento(null)).toBeNull();
    expect(interpretarEvento("x")).toBeNull();
    expect(interpretarEvento({ event: "PAYMENT_CONFIRMED" })).toBeNull();
    expect(interpretarEvento({ event: "X", payment: { value: 1 } })).toBeNull();
  });
});

describe("decidirAcao", () => {
  it("confirmado atrasado não desfaz um estorno", () => {
    const e = interpretarEvento(corpo("PAYMENT_CONFIRMED"))!;
    expect(decidirAcao("REFUNDED", e)).toBe("registrar");
  });
  it("confirmado sobre pendente libera", () => {
    const e = interpretarEvento(corpo("PAYMENT_CONFIRMED"))!;
    expect(decidirAcao("PENDING", e)).toBe("liberar");
    expect(decidirAcao(null, e)).toBe("liberar");
  });
  it("estorno continua revogando", () => {
    const e = interpretarEvento(corpo("PAYMENT_REFUNDED"))!;
    expect(decidirAcao("CONFIRMED", e)).toBe("revogar");
  });
  it("cartão: RECEIVED depois de CONFIRMED não estende de novo", () => {
    const e = interpretarEvento(corpo("PAYMENT_RECEIVED"))!;
    expect(decidirAcao("CONFIRMED", e)).toBe("registrar");
    expect(decidirAcao("RECEIVED", e)).toBe("registrar");
  });
  it("estorno de cobrança que nunca foi paga não tira mês", () => {
    const e = interpretarEvento(corpo("PAYMENT_REFUNDED"))!;
    expect(decidirAcao("PENDING", e)).toBe("registrar");
  });
});

describe("vencimento", () => {
  it("conta os dias no fuso de São Paulo", () => {
    // 02:00 UTC de 10/03 ainda é 09/03 em São Paulo (UTC-3).
    expect(vencimento(new Date("2026-03-10T02:00:00Z"), 3)).toBe("2026-03-12");
  });
  it("vira o mês", () => {
    expect(vencimento(new Date("2026-01-30T15:00:00Z"), 3)).toBe("2026-02-02");
  });
});

describe("telefoneParaAsaas", () => {
  it("tira o 55", () => expect(telefoneParaAsaas("5511987654321")).toBe("11987654321"));
  it("aceita fixo", () => expect(telefoneParaAsaas("551133334444")).toBe("1133334444"));
  it("descarta o que não é telefone", () => {
    expect(telefoneParaAsaas("123")).toBeUndefined();
    expect(telefoneParaAsaas(null)).toBeUndefined();
  });
});

describe("CPF / CNPJ", () => {
  it("valida CPF", () => {
    expect(cpfValido("111.444.777-35")).toBe(true);
    expect(cpfValido("111.444.777-36")).toBe(false);
    expect(cpfValido("111.111.111-11")).toBe(false);
  });
  it("valida CNPJ", () => {
    expect(cnpjValido("11.222.333/0001-81")).toBe(true);
    expect(cnpjValido("11.222.333/0001-82")).toBe(false);
    expect(cnpjValido("00.000.000/0000-00")).toBe(false);
  });
  it("documentoValido aceita um ou outro", () => {
    expect(documentoValido("11144477735")).toBe(true);
    expect(documentoValido("11222333000181")).toBe(true);
    expect(documentoValido("123")).toBe(false);
  });
  it("máscara", () => {
    expect(mascaraDocumento("11144477735")).toBe("111.444.777-35");
    expect(mascaraDocumento("11222333000181")).toBe("11.222.333/0001-81");
  });
});

describe("cliente HTTP do Asaas", () => {
  function fetchFalso(status: number, resposta: unknown) {
    const chamadas: { url: string; init: RequestInit }[] = [];
    const f = (async (url: string, init: RequestInit) => {
      chamadas.push({ url, init });
      return new Response(JSON.stringify(resposta), { status });
    }) as unknown as typeof fetch;
    return { f, chamadas };
  }

  it("escolhe o ambiente pela variável", () => {
    expect(urlBaseAsaas("production")).toBe("https://api.asaas.com/v3");
    expect(urlBaseAsaas("sandbox")).toBe("https://api-sandbox.asaas.com/v3");
    expect(urlBaseAsaas(undefined)).toBe("https://api-sandbox.asaas.com/v3");
  });

  it("aceita ASAAS_ENV com espaço, maiúscula ou em português", () => {
    expect(normalizarAmbiente(" Production ")).toBe("production");
    expect(normalizarAmbiente("produção")).toBe("production");
    expect(normalizarAmbiente("sandbox")).toBe("sandbox");
    expect(normalizarAmbiente(undefined)).toBe("sandbox");
  });

  it("limpa a chave colada e devolve o $ do começo", () => {
    expect(limparChaveAsaas('  "$aact_prod_abc"\n')).toBe("$aact_prod_abc");
    expect(limparChaveAsaas("aact_prod_abc")).toBe("$aact_prod_abc");
    expect(limparChaveAsaas("$aact_hmlg_abc")).toBe("$aact_hmlg_abc");
  });

  it("o prefixo da chave decide o ambiente", () => {
    expect(ambienteDaChave("$aact_prod_abc")).toBe("production");
    expect(ambienteDaChave("$aact_hmlg_abc")).toBe("sandbox");
    expect(ambienteDaChave("$aact_YTU5abc")).toBeNull();
  });

  it("chave de produção vai para produção mesmo com ASAAS_ENV vazio", async () => {
    const { f, chamadas } = fetchFalso(200, { id: "cus_1" });
    await criarClienteAsaas(
      { apiKey: " aact_prod_xyz ", ambiente: undefined, fetch: f },
      { nome: "Loja", email: null, documento: "11144477735", referencia: ID }
    );
    expect(chamadas[0].url).toBe("https://api.asaas.com/v3/customers");
    expect((chamadas[0].init.headers as Record<string, string>).access_token).toBe("$aact_prod_xyz");
  });

  it("chave de sandbox vai para o sandbox mesmo com ASAAS_ENV=production", async () => {
    const { f, chamadas } = fetchFalso(200, { id: "cus_1" });
    await criarClienteAsaas(
      { apiKey: "$aact_hmlg_xyz", ambiente: "production", fetch: f },
      { nome: "Loja", email: null, documento: "11144477735", referencia: ID }
    );
    expect(chamadas[0].url).toBe("https://api-sandbox.asaas.com/v3/customers");
  });

  it("diagnóstico mostra o formato da chave, nunca ela, e o motivo da recusa", async () => {
    const { f } = fetchFalso(401, { errors: [{ code: "invalid_access_token", description: "A chave de API informada não pertence a este ambiente" }] });
    const erro = console.error;
    console.error = () => {};
    const d = await diagnosticarAsaas({ apiKey: " $aact_prod_segredo123 ", ambiente: "sandbox", fetch: f });
    console.error = erro;
    expect(d.ok).toBe(false);
    expect(d.status).toBe(401);
    expect(d.ambienteUsado).toBe("production");
    expect(d.ambientePelaChave).toBe(true);
    expect(d.prefixoDaChave).toBe("$aact_prod_");
    expect(d.chaveTinhaEspacoOuAspas).toBe(true);
    expect(d.mensagem).toMatch(/não pertence/);
    expect(JSON.stringify(d)).not.toContain("segredo123");
  });

  it("diagnóstico ok quando o Asaas aceita", async () => {
    const { f, chamadas } = fetchFalso(200, { data: [] });
    const d = await diagnosticarAsaas({ apiKey: "$aact_hmlg_x", ambiente: undefined, fetch: f });
    expect(d.ok).toBe(true);
    expect(chamadas[0].init.method).toBe("GET");
    expect(chamadas[0].url).toBe("https://api-sandbox.asaas.com/v3/customers?limit=1");
  });

  it("ASAAS_API_URL vence o padrão, e só se for https", () => {
    expect(urlBaseAsaas("sandbox", "https://outra.asaas.com/v3/")).toBe("https://outra.asaas.com/v3");
    expect(urlBaseAsaas("sandbox", "http://inseguro")).toBe("https://api-sandbox.asaas.com/v3");
  });

  it("cria a cobrança com a chave no cabeçalho e a conta na referência", async () => {
    const { f, chamadas } = fetchFalso(200, { id: "pay_1", invoiceUrl: "https://x/i/1", status: "PENDING", value: 97 });
    const r = await criarCobrancaAsaas(
      { apiKey: "chave", ambiente: "sandbox", fetch: f },
      { clienteId: "cus_1", valor: 97, vencimento: "2026-03-12", descricao: "Acesso", referencia: ID }
    );
    expect(r.invoiceUrl).toBe("https://x/i/1");
    expect(chamadas[0].url).toBe("https://api-sandbox.asaas.com/v3/payments");
    const h = chamadas[0].init.headers as Record<string, string>;
    expect(h.access_token).toBe("chave");
    expect(h["User-Agent"]).toBeTruthy();
    const enviado = JSON.parse(String(chamadas[0].init.body));
    expect(enviado).toMatchObject({
      customer: "cus_1",
      billingType: "UNDEFINED",
      value: 97,
      externalReference: ID,
    });
  });

  it("manda o documento só com dígitos", async () => {
    const { f, chamadas } = fetchFalso(200, { id: "cus_1" });
    await criarClienteAsaas(
      { apiKey: "k", ambiente: "sandbox", fetch: f },
      { nome: "Loja", email: "a@b.c", documento: "111.444.777-35", referencia: ID }
    );
    expect(JSON.parse(String(chamadas[0].init.body)).cpfCnpj).toBe("11144477735");
  });

  it("erro do Asaas vira ErroAsaas com a descrição", async () => {
    const { f } = fetchFalso(400, { errors: [{ code: "invalid_cpfCnpj", description: "CPF/CNPJ inválido." }] });
    const p = criarClienteAsaas(
      { apiKey: "k", ambiente: "sandbox", fetch: f },
      { nome: "L", email: null, documento: "1", referencia: ID }
    );
    await expect(p).rejects.toBeInstanceOf(ErroAsaas);
    const e = await p.catch((x) => x);
    expect(traduzErroAsaas(e)).toMatch(/CPF\/CNPJ/);
  });

  it("chave inválida vira mensagem de configuração", () => {
    expect(traduzErroAsaas(new ErroAsaas(401, [], "x"))).toMatch(/chave do Asaas/);
  });
});
