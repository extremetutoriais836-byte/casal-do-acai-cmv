import { timingSafeEqual } from "node:crypto";
import { somenteDigitos } from "./format";

/**
 * Integração com o Asaas — SERVER-ONLY (usa node:crypto e é chamada com a
 * chave da API). Nunca importar em componente "use client".
 *
 * O módulo não lê variável de ambiente nenhuma: quem chama passa a chave e o
 * ambiente. Assim as decisões (o que um evento faz, quando a cobrança vence,
 * se o token confere) são funções puras, testadas sem rede.
 */

export type AmbienteAsaas = "sandbox" | "production";

/**
 * Endereço da API. `urlForcada` (variável ASAAS_API_URL) vence tudo — serve
 * para corrigir o endereço sem mexer no código se o Asaas mudar o domínio.
 */
export function urlBaseAsaas(ambiente: string | undefined, urlForcada?: string): string {
  const forcada = urlForcada?.trim();
  if (forcada && /^https:\/\//.test(forcada)) return forcada.replace(/\/+$/, "");
  return normalizarAmbiente(ambiente) === "production"
    ? "https://api.asaas.com/v3"
    : "https://api-sandbox.asaas.com/v3";
}

/** ASAAS_ENV como a pessoa digitou ("Production ", "produção") -> o valor que vale. */
export function normalizarAmbiente(bruto: string | undefined): AmbienteAsaas {
  const v = (bruto ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
  return v === "production" || v === "producao" || v === "prod" ? "production" : "sandbox";
}

/**
 * A chave como foi colada na Vercel pode vir com espaço, aspas ou sem o `$`
 * do começo (ele some fácil ao copiar). Devolve a chave no formato do Asaas.
 */
export function limparChaveAsaas(bruta: string): string {
  let k = bruta.trim().replace(/^["']+|["']+$/g, "").trim();
  if (k.startsWith("aact_")) k = `$${k}`;
  return k;
}

/**
 * As chaves do Asaas dizem de qual ambiente são: `$aact_prod_` é produção e
 * `$aact_hmlg_` é sandbox. Quando o prefixo diz, ele vence o ASAAS_ENV —
 * chave de produção mandada para o sandbox (ou o contrário) é sempre
 * recusada, e esse é o erro de configuração mais comum.
 */
export function ambienteDaChave(chave: string): AmbienteAsaas | null {
  if (chave.startsWith("$aact_prod_")) return "production";
  if (chave.startsWith("$aact_hmlg_")) return "sandbox";
  return null;
}

/* ------------------------------------------------------------------ *
 *  Webhook
 * ------------------------------------------------------------------ */

/**
 * O Asaas manda, em todo webhook, o token cadastrado no painel no cabeçalho
 * `asaas-access-token`. Comparação em tempo constante, para o tempo de
 * resposta não vazar quantos caracteres batem.
 */
export function tokenConfere(recebido: string | null | undefined, esperado: string): boolean {
  if (!recebido || !esperado) return false;
  const a = Buffer.from(recebido);
  const b = Buffer.from(esperado);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** Status de cobrança que significam "o dinheiro entrou". */
export const STATUS_PAGOS = new Set(["CONFIRMED", "RECEIVED", "RECEIVED_IN_CASH"]);

export type AcaoEvento = "liberar" | "revogar" | "registrar";

export interface EventoAsaas {
  /** Chave de idempotência: o id do evento, ou pagamento+evento se faltar. */
  eventId: string;
  evento: string;
  pagamentoId: string;
  clienteId: string | null;
  /** O id da conta no app, se a cobrança nasceu aqui (externalReference). */
  restauranteId: string | null;
  /** Assinatura recorrente que gerou a cobrança (sub_...), se houver. */
  assinaturaId: string | null;
  status: string;
  valor: number;
  invoiceUrl: string | null;
  acao: AcaoEvento;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Lê o corpo do webhook. Devolve null se não for um evento de cobrança. */
export function interpretarEvento(corpo: unknown): EventoAsaas | null {
  if (typeof corpo !== "object" || corpo === null) return null;
  const c = corpo as Record<string, unknown>;
  const evento = typeof c.event === "string" ? c.event : null;
  const pg = (typeof c.payment === "object" && c.payment !== null
    ? c.payment
    : null) as Record<string, unknown> | null;
  if (!evento || !pg || typeof pg.id !== "string") return null;

  const ref = typeof pg.externalReference === "string" ? pg.externalReference.trim() : "";
  const status = typeof pg.status === "string" ? pg.status : "";

  let acao: AcaoEvento = "registrar";
  if (evento === "PAYMENT_CONFIRMED" || evento === "PAYMENT_RECEIVED") acao = "liberar";
  else if (evento === "PAYMENT_REFUNDED") acao = "revogar";

  return {
    eventId: typeof c.id === "string" && c.id ? c.id : `${pg.id}:${evento}`,
    evento,
    pagamentoId: pg.id,
    clienteId: typeof pg.customer === "string" ? pg.customer : null,
    restauranteId: UUID.test(ref) ? ref.toLowerCase() : null,
    assinaturaId: typeof pg.subscription === "string" && pg.subscription ? pg.subscription : null,
    status,
    valor: Number(pg.value) || 0,
    invoiceUrl: typeof pg.invoiceUrl === "string" ? pg.invoiceUrl : null,
    acao,
  };
}

export interface EventoAssinatura {
  eventId: string;
  evento: string;
  assinaturaId: string;
  /** A assinatura deixou de existir no Asaas: não cobra mais nada. */
  encerrada: boolean;
}

/**
 * Eventos da ASSINATURA em si (não da cobrança). O que importa: ela ser
 * apagada ou desativada no Asaas — inclusive pelo painel do Asaas, à mão.
 */
export function interpretarEventoAssinatura(corpo: unknown): EventoAssinatura | null {
  if (typeof corpo !== "object" || corpo === null) return null;
  const c = corpo as Record<string, unknown>;
  const evento = typeof c.event === "string" ? c.event : null;
  const sub = (typeof c.subscription === "object" && c.subscription !== null
    ? c.subscription
    : null) as Record<string, unknown> | null;
  if (!evento || !evento.startsWith("SUBSCRIPTION_") || !sub || typeof sub.id !== "string") return null;
  const encerrada =
    evento === "SUBSCRIPTION_DELETED" ||
    evento === "SUBSCRIPTION_INACTIVATED" ||
    sub.deleted === true ||
    sub.status === "INACTIVE" ||
    sub.status === "EXPIRED";
  return {
    eventId: typeof c.id === "string" && c.id ? c.id : `${sub.id}:${evento}`,
    evento,
    assinaturaId: sub.id,
    encerrada,
  };
}

/* Quantas vezes cada pagamento estende o acesso é decidido no banco, num
 * passo só: registrar_pagamento(), em schema_cobranca_atomica.sql. */

/* ------------------------------------------------------------------ *
 *  Cobrança
 * ------------------------------------------------------------------ */

/** Data AAAA-MM-DD no fuso de São Paulo, `dias` depois de `agora`. */
export function vencimento(agora: Date, dias = 3): string {
  const alvo = new Date(agora.getTime() + dias * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(alvo);
}

/** O Asaas quer o celular sem o 55: (11) 98765-4321 -> 11987654321. */
export function telefoneParaAsaas(armazenado: string | null | undefined): string | undefined {
  const d = somenteDigitos(armazenado ?? "");
  const local = d.startsWith("55") && d.length >= 12 ? d.slice(2) : d;
  return local.length === 10 || local.length === 11 ? local : undefined;
}

export class ErroAsaas extends Error {
  constructor(
    public status: number,
    public erros: { code?: string; description?: string }[],
    mensagem: string
  ) {
    super(mensagem);
    this.name = "ErroAsaas";
  }
}

export interface ConfigAsaas {
  apiKey: string;
  ambiente: string | undefined;
  /** ASAAS_API_URL, se definida. */
  url?: string;
  /** Injetável para teste. */
  fetch?: typeof fetch;
}

/** O Asaas pede pelo menos 60 s de espera na criação com cartão. */
const ESPERA_MS = 70_000;

async function chamar<T>(
  cfg: ConfigAsaas,
  metodo: "GET" | "POST" | "PUT" | "DELETE",
  caminho: string,
  corpo?: unknown
): Promise<T> {
  const f = cfg.fetch ?? fetch;
  const chave = limparChaveAsaas(cfg.apiKey);
  const ambiente = ambienteDaChave(chave) ?? normalizarAmbiente(cfg.ambiente);
  const base = urlBaseAsaas(ambiente, cfg.url);
  const resp = await f(`${base}${caminho}`, {
    method: metodo,
    headers: {
      "Content-Type": "application/json",
      access_token: chave,
      // O Asaas exige User-Agent nas contas novas.
      "User-Agent": "locus-calculadora-cmv",
    },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
    signal: AbortSignal.timeout(ESPERA_MS),
  });
  const dados = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
  if (!resp.ok) {
    const erros = (Array.isArray(dados.errors) ? dados.errors : []) as {
      code?: string;
      description?: string;
    }[];
    if (resp.status === 401) {
      // Diagnóstico para os logs da Vercel. Só o formato da chave, nunca ela.
      console.error("[asaas] chave recusada (401)", {
        endereco: base,
        ambienteDaVariavel: cfg.ambiente ?? "(vazio)",
        prefixoDaChave: chave.slice(0, 11),
        tamanhoDaChave: chave.length,
      });
    }
    const msg = erros.map((e) => e.description).filter(Boolean).join(" ") || `HTTP ${resp.status}`;
    throw new ErroAsaas(resp.status, erros, msg);
  }
  return dados as T;
}

export interface DiagnosticoAsaas {
  ok: boolean;
  /** HTTP devolvido pelo Asaas; null se nem chegou lá. */
  status: number | null;
  endereco: string;
  ambienteDaVariavel: string;
  ambienteUsado: AmbienteAsaas;
  /** O ambiente veio do prefixo da chave (e não do ASAAS_ENV)? */
  ambientePelaChave: boolean;
  /** Só o começo, que é o formato público da chave — nunca ela toda. */
  prefixoDaChave: string;
  tamanhoDaChave: number;
  cifroesNaChave: number;
  chaveTinhaEspacoOuAspas: boolean;
  mensagem: string;
}

/**
 * Teste de conexão do painel admin: uma leitura inofensiva (lista 1
 * cliente) para saber se o Asaas aceita a chave, e com que formato a chave
 * chegou ao servidor. Nada é criado no Asaas.
 */
export async function diagnosticarAsaas(cfg: ConfigAsaas): Promise<DiagnosticoAsaas> {
  const chave = limparChaveAsaas(cfg.apiKey);
  const pelaChave = ambienteDaChave(chave);
  const ambienteUsado = pelaChave ?? normalizarAmbiente(cfg.ambiente);
  const base = {
    endereco: urlBaseAsaas(ambienteUsado, cfg.url),
    ambienteDaVariavel: cfg.ambiente?.trim() ? cfg.ambiente : "(vazio)",
    ambienteUsado,
    ambientePelaChave: pelaChave !== null,
    prefixoDaChave: chave.slice(0, 11),
    tamanhoDaChave: chave.length,
    cifroesNaChave: (chave.match(/\$/g) ?? []).length,
    chaveTinhaEspacoOuAspas: chave !== cfg.apiKey,
  };
  try {
    await chamar(cfg, "GET", "/customers?limit=1");
    return { ...base, ok: true, status: 200, mensagem: "O Asaas aceitou a chave." };
  } catch (e) {
    if (e instanceof ErroAsaas) {
      return { ...base, ok: false, status: e.status, mensagem: e.message };
    }
    return { ...base, ok: false, status: null, mensagem: e instanceof Error ? e.message : String(e) };
  }
}

export async function criarClienteAsaas(
  cfg: ConfigAsaas,
  dados: { nome: string; email: string | null; documento: string; telefone?: string; referencia: string }
): Promise<{ id: string }> {
  return chamar(cfg, "POST", "/customers", {
    name: dados.nome,
    email: dados.email ?? undefined,
    cpfCnpj: somenteDigitos(dados.documento),
    mobilePhone: dados.telefone,
    externalReference: dados.referencia,
  });
}

export async function criarCobrancaAsaas(
  cfg: ConfigAsaas,
  dados: { clienteId: string; valor: number; vencimento: string; descricao: string; referencia: string }
): Promise<{ id: string; invoiceUrl: string; status: string; value: number }> {
  return chamar(cfg, "POST", "/payments", {
    customer: dados.clienteId,
    // UNDEFINED: o cliente escolhe Pix, boleto ou cartão na página do Asaas.
    billingType: "UNDEFINED",
    value: dados.valor,
    dueDate: dados.vencimento,
    description: dados.descricao,
    externalReference: dados.referencia,
  });
}

export interface CartaoParaAsaas {
  nome: string;
  numero: string;
  /** "05" */
  mes: string;
  /** "2027" */
  ano: string;
  cvv: string;
}

export interface TitularParaAsaas {
  nome: string;
  email: string;
  documento: string;
  cep: string;
  numeroEndereco: string;
  telefone: string;
}

export interface AssinaturaCriada {
  id: string;
  status?: string;
  nextDueDate?: string;
  creditCard?: { creditCardNumber?: string; creditCardBrand?: string } | null;
}

/**
 * Assinatura mensal no cartão. Com `proximaCobranca` no futuro, a primeira
 * mensalidade só é cobrada nesse dia (o teste grátis); com a data de hoje,
 * é cobrada na hora.
 *
 * O cartão vai direto daqui para o Asaas, em HTTPS, e não é guardado nem
 * registrado em lugar nenhum do app — nem em log.
 */
export async function criarAssinaturaCartao(
  cfg: ConfigAsaas,
  dados: {
    clienteId: string;
    valor: number;
    proximaCobranca: string;
    descricao: string;
    referencia: string;
    cartao: CartaoParaAsaas;
    titular: TitularParaAsaas;
    ip: string;
  }
): Promise<AssinaturaCriada> {
  return chamar(cfg, "POST", "/subscriptions", {
    customer: dados.clienteId,
    billingType: "CREDIT_CARD",
    cycle: "MONTHLY",
    value: dados.valor,
    nextDueDate: dados.proximaCobranca,
    description: dados.descricao,
    externalReference: dados.referencia,
    creditCard: {
      holderName: dados.cartao.nome.trim(),
      number: somenteDigitos(dados.cartao.numero),
      expiryMonth: dados.cartao.mes,
      expiryYear: dados.cartao.ano,
      ccv: dados.cartao.cvv.trim(),
    },
    creditCardHolderInfo: {
      name: dados.titular.nome.trim(),
      email: dados.titular.email,
      cpfCnpj: somenteDigitos(dados.titular.documento),
      postalCode: somenteDigitos(dados.titular.cep),
      addressNumber: dados.titular.numeroEndereco.trim(),
      phone: somenteDigitos(dados.titular.telefone),
      mobilePhone: somenteDigitos(dados.titular.telefone),
    },
    remoteIp: dados.ip,
  });
}

/** Cancela a assinatura no Asaas. Já apagada (404) conta como cancelada. */
export async function cancelarAssinaturaAsaas(cfg: ConfigAsaas, assinaturaId: string): Promise<void> {
  try {
    await chamar(cfg, "DELETE", `/subscriptions/${encodeURIComponent(assinaturaId)}`);
  } catch (e) {
    if (e instanceof ErroAsaas && e.status === 404) return;
    throw e;
  }
}

/** Assinaturas vivas desta conta no Asaas, inclusive uma que o app não chegou a gravar. */
export async function assinaturasVivas(cfg: ConfigAsaas, clienteId: string, referencia: string): Promise<string[]> {
  const r = await chamar<{ data?: { id: string; externalReference?: string | null; deleted?: boolean }[] }>(
    cfg,
    "GET",
    `/subscriptions?customer=${encodeURIComponent(clienteId)}&status=ACTIVE&limit=100`
  );
  return (r.data ?? []).filter((s) => !s.deleted && s.externalReference === referencia).map((s) => s.id);
}

/** AAAA-MM-DD + n dias, sem passar por fuso. */
export function somarDiasData(data: string, dias: number): string {
  const [a, m, d] = data.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

interface CobrancaAsaas {
  id: string;
  status: string;
  billingType: string;
  value: number;
  dueDate: string;
}

/** As datas de uma assinatura: a próxima a gerar e as já geradas em aberto. */
export interface DatasAssinatura {
  proxima: string;
  abertas: { id: string; dueDate: string }[];
}

async function lerAssinatura(cfg: ConfigAsaas, assinaturaId: string) {
  const base = `/subscriptions/${encodeURIComponent(assinaturaId)}`;
  const sub = await chamar<{ status?: string; deleted?: boolean; nextDueDate?: string }>(cfg, "GET", base);
  if (sub.deleted || sub.status !== "ACTIVE" || !sub.nextDueDate) {
    throw new Error("A assinatura não está ativa no Asaas.");
  }
  const { data } = await chamar<{ data?: CobrancaAsaas[] }>(cfg, "GET", `${base}/payments?limit=100`);
  return {
    proxima: sub.nextDueDate.slice(0, 10),
    abertas: (data ?? []).filter((c) => c.status === "PENDING" || c.status === "OVERDUE"),
  };
}

/** Lê as datas de hoje no Asaas, para guardar ANTES de mudar qualquer coisa. */
export async function datasDaAssinatura(cfg: ConfigAsaas, assinaturaId: string): Promise<DatasAssinatura> {
  const { proxima, abertas } = await lerAssinatura(cfg, assinaturaId);
  return { proxima, abertas: abertas.map(({ id, dueDate }) => ({ id, dueDate })) };
}

/**
 * Empurra a cobrança de uma assinatura para `antes` + `dias` e devolve a data
 * (AAAA-MM-DD) da próxima. O alvo é sempre contado das datas guardadas, então
 * repetir a chamada (queda no meio, clique duplo) não empurra de novo.
 *
 * O Asaas gera a mensalidade com até 40 dias de antecedência, e mudar o
 * `nextDueDate` da assinatura NÃO mexe na que já foi gerada. Então são duas
 * mudanças: a cobrança pendente e a data da próxima a gerar. No fim, confere
 * lendo de novo. Se qualquer passo falhar, as duas datas voltam.
 *
 * Mudar data de assinatura no cartão usa a tokenização do Asaas; se a conta
 * não puder, ele recusa — e nada muda.
 */
export async function adiarAssinatura(
  cfg: ConfigAsaas,
  assinaturaId: string,
  dias: number,
  antes: DatasAssinatura,
  agora: Date = new Date()
): Promise<string> {
  const base = `/subscriptions/${encodeURIComponent(assinaturaId)}`;
  const alvos = new Map(antes.abertas.map((c) => [c.id, somarDiasData(c.dueDate, dias)]));
  const originais = new Map(antes.abertas.map((c) => [c.id, c.dueDate]));
  const alvoProxima = somarDiasData(antes.proxima, dias);

  const hoje = await lerAssinatura(cfg, assinaturaId);
  for (const c of hoje.abertas) {
    if (c.dueDate === alvos.get(c.id)) continue; // já foi, numa tentativa anterior
    if (c.dueDate !== originais.get(c.id)) {
      throw new Error("As datas mudaram no Asaas desde o começo desta concessão. Confira por lá.");
    }
    if (c.status === "OVERDUE") throw new Error("Há uma mensalidade vencida em aberto: resolva-a no Asaas primeiro.");
    if (c.dueDate <= vencimento(agora, 0)) {
      throw new Error("A cobrança é para hoje e pode já estar no cartão. Tente amanhã.");
    }
  }
  if (hoje.proxima !== antes.proxima && hoje.proxima !== alvoProxima) {
    throw new Error("As datas mudaram no Asaas desde o começo desta concessão. Confira por lá.");
  }

  const mudarData = (c: CobrancaAsaas, dueDate: string) =>
    chamar(cfg, "PUT", `/payments/${encodeURIComponent(c.id)}`, {
      billingType: c.billingType,
      value: c.value,
      dueDate,
    });
  const mudadas: CobrancaAsaas[] = [];
  let mudouProxima = false;
  try {
    for (const c of hoje.abertas) {
      const alvo = alvos.get(c.id)!;
      if (c.dueDate === alvo) continue;
      mudadas.push(c);
      await mudarData(c, alvo);
    }
    if (hoje.proxima !== alvoProxima) {
      mudouProxima = true;
      await chamar(cfg, "PUT", base, { nextDueDate: alvoProxima });
    }
    // O Asaas pode responder "ok" e manter a data: só vale o que ele devolve.
    const depois = await lerAssinatura(cfg, assinaturaId);
    const presa = depois.abertas.find((c) => alvos.has(c.id) && c.dueDate !== alvos.get(c.id));
    if (presa || depois.proxima !== alvoProxima) {
      throw new Error(`O Asaas manteve a cobrança em ${presa?.dueDate ?? depois.proxima}.`);
    }
  } catch (e) {
    if (mudouProxima) {
      await chamar(cfg, "PUT", base, { nextDueDate: antes.proxima }).catch(() =>
        console.error(`[asaas] não consegui devolver a próxima cobrança de ${assinaturaId} para ${antes.proxima}`)
      );
    }
    for (const c of mudadas) {
      await mudarData(c, originais.get(c.id)!).catch(() =>
        console.error(`[asaas] não consegui devolver a data da cobrança ${c.id} para ${originais.get(c.id)}`)
      );
    }
    throw e;
  }

  return [...alvos.values()].sort()[0] ?? alvoProxima;
}

/** Mensagem para o lojista quando o Asaas recusa. */
export function traduzErroAsaas(e: unknown): string {
  if (e instanceof ErroAsaas) {
    if (e.status === 401) return "O pagamento está mal configurado (chave do Asaas inválida). Avise o suporte.";
    const desc = e.erros.map((x) => x.description).filter(Boolean).join(" ");
    if (/cpf|cnpj/i.test(desc)) return "O Asaas recusou o CPF/CNPJ. Confira os números.";
    if (/cart[aã]o|autoriza|recusad|negad|transa[cç][aã]o|saldo|limite/i.test(desc)) {
      return `O cartão foi recusado${desc ? `: ${desc}` : "."} Confira os dados ou use outro cartão.`;
    }
    if (/cep|postal|endere[cç]o/i.test(desc)) return "O Asaas recusou o CEP ou o número do endereço. Confira.";
    return `O Asaas recusou a cobrança: ${desc || e.message}`;
  }
  return "Não foi possível falar com o Asaas agora. Tente de novo em instantes.";
}
