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
/** Status que desfazem o pagamento. */
export const STATUS_DESFEITOS = new Set(["REFUNDED"]);

export type AcaoEvento = "liberar" | "revogar" | "registrar";

export interface EventoAsaas {
  /** Chave de idempotência: o id do evento, ou pagamento+evento se faltar. */
  eventId: string;
  evento: string;
  pagamentoId: string;
  clienteId: string | null;
  /** O id da conta no app, se a cobrança nasceu aqui (externalReference). */
  restauranteId: string | null;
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
    status,
    valor: Number(pg.value) || 0,
    invoiceUrl: typeof pg.invoiceUrl === "string" ? pg.invoiceUrl : null,
    acao,
  };
}

/**
 * Cada pagamento estende a assinatura UMA vez. Por isso:
 *   - cartão manda PAYMENT_CONFIRMED e, dias depois, PAYMENT_RECEIVED para a
 *     MESMA cobrança. Se ela já estava paga, o segundo aviso só registra —
 *     senão um pagamento valeria dois meses.
 *   - evento atrasado não desfaz um estorno: cobrança já estornada que
 *     recebe um "confirmado" velho só registra.
 *   - estorno de cobrança que nunca foi paga não tira mês nenhum.
 */
export function decidirAcao(statusAtualDaCompra: string | null, ev: EventoAsaas): AcaoEvento {
  const atual = statusAtualDaCompra ?? "";
  if (ev.acao === "liberar" && (STATUS_PAGOS.has(atual) || STATUS_DESFEITOS.has(atual))) {
    return "registrar";
  }
  if (ev.acao === "revogar" && atual && !STATUS_PAGOS.has(atual)) {
    return "registrar";
  }
  return ev.acao;
}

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

async function chamar<T>(cfg: ConfigAsaas, metodo: "GET" | "POST", caminho: string, corpo?: unknown): Promise<T> {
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

/** Mensagem para o lojista quando o Asaas recusa. */
export function traduzErroAsaas(e: unknown): string {
  if (e instanceof ErroAsaas) {
    if (e.status === 401) return "O pagamento está mal configurado (chave do Asaas inválida). Avise o suporte.";
    const desc = e.erros.map((x) => x.description).filter(Boolean).join(" ");
    if (/cpf|cnpj/i.test(desc)) return "O Asaas recusou o CPF/CNPJ. Confira os números.";
    return `O Asaas recusou a cobrança: ${desc || e.message}`;
  }
  return "Não foi possível falar com o Asaas agora. Tente de novo em instantes.";
}
