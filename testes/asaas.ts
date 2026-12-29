/**
 * Um Asaas de mentira, com memória: clientes, assinaturas e mensalidades com
 * data. Segue o que a documentação descreve; o comportamento real se confere
 * com scripts/sandbox-asaas.mjs.
 */

interface Assinatura { id: string; customer: string; externalReference: string | null; value: number; nextDueDate: string; status: string }
interface Mensalidade { id: string; subscription: string; customer: string; value: number; dueDate: string; status: string; billingType: string }
type Corpo = Record<string, unknown>;

export class AsaasDeMentira {
  assinaturas: Assinatura[] = [];
  mensalidades: Mensalidade[] = [];
  chamadas: string[] = [];
  /** Conta sem tokenização: o Asaas recusa mudar a data. */
  recusaMudarData = false;
  /** Quantas próximas mudanças de data ficam sem resposta (depois de feitas). */
  semRespostaAoMudar = 0;
  private n = 0;

  fetch = async (url: string, init: RequestInit): Promise<Response> => {
    const caminho = url.replace(/^.*\/v3/, "");
    const corpo = init.body ? (JSON.parse(String(init.body)) as Corpo) : {};
    this.chamadas.push(`${init.method} ${caminho}`);
    const ok = (d: unknown) => new Response(JSON.stringify(d), { status: 200 });
    const nao = (s: number, m: string) => new Response(JSON.stringify({ errors: [{ description: m }] }), { status: s });

    if (init.method === "POST" && caminho === "/customers") return ok({ id: `cus_${++this.n}` });
    if (init.method === "POST" && caminho === "/subscriptions") {
      if (String((corpo.creditCard as Corpo)?.number) === "4916561358240741") return nao(400, "Transação não autorizada.");
      const s: Assinatura = {
        id: `sub_${++this.n}`, customer: String(corpo.customer), externalReference: String(corpo.externalReference),
        value: Number(corpo.value), nextDueDate: maisUmMes(String(corpo.nextDueDate)), status: "ACTIVE",
      };
      this.assinaturas.push(s);
      this.mensalidades.push({
        id: `pay_${++this.n}`, subscription: s.id, customer: s.customer, value: s.value,
        dueDate: String(corpo.nextDueDate), status: "PENDING", billingType: "CREDIT_CARD",
      });
      return ok({ ...s, creditCard: { creditCardNumber: "4444", creditCardBrand: "VISA" } });
    }
    if (init.method === "GET" && caminho.startsWith("/subscriptions?")) {
      const cliente = new URL(url).searchParams.get("customer");
      return ok({ data: this.assinaturas.filter((s) => s.customer === cliente && s.status === "ACTIVE") });
    }
    const confirmada = caminho.match(/^\/sandbox\/payment\/(\w+)\/confirm$/);
    if (confirmada) {
      const m = this.mensalidades.find((x) => x.id === confirmada[1]);
      if (!m) return nao(404, "não existe");
      m.status = "CONFIRMED";
      return ok(m);
    }
    const [, tipo, id, resto] = caminho.split("?")[0].split("/");
    if (tipo === "subscriptions") {
      const s = this.assinaturas.find((x) => x.id === id);
      if (!s) return nao(404, "não existe");
      if (resto === "payments") return ok({ data: this.mensalidades.filter((m) => m.subscription === id) });
      if (init.method === "GET") return ok(s);
      if (init.method === "DELETE") {
        // Remover a assinatura remove também as cobranças em aberto dela.
        s.status = "INACTIVE";
        this.mensalidades = this.mensalidades.filter((m) => m.subscription !== id || m.status === "CONFIRMED");
        return ok({ deleted: true });
      }
      if (this.recusaMudarData) return nao(400, "Tokenização não habilitada.");
      s.nextDueDate = String(corpo.nextDueDate);
      this.talvezCair();
      return ok(s);
    }
    const m = this.mensalidades.find((x) => x.id === id);
    if (!m) return nao(404, "não existe");
    if (this.recusaMudarData) return nao(400, "Tokenização não habilitada.");
    m.dueDate = String(corpo.dueDate);
    this.talvezCair();
    return ok(m);
  };

  private talvezCair() {
    if (this.semRespostaAoMudar > 0) {
      this.semRespostaAoMudar--;
      throw new DOMException("sem resposta", "TimeoutError");
    }
  }

  /** Assinaturas que ainda cobram. */
  vivas = () => this.assinaturas.filter((s) => s.status === "ACTIVE");
  emAberto = () => this.mensalidades.filter((m) => m.status === "PENDING");
}

function maisUmMes(d: string): string {
  const [a, m, dia] = d.split("-").map(Number);
  return new Date(Date.UTC(a, m, dia)).toISOString().slice(0, 10);
}
