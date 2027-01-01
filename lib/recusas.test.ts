import { describe, expect, it } from "vitest";
import { ErroAsaas } from "./asaas";
import { lojasComRecusa, oQueFazer, recusaDe, SEM_RESPOSTA, type ContaDoCartao } from "./recusas";

const asaas = (status: number, code: string, description: string) => new ErroAsaas(status, [{ code, description }], description);

describe("o que se guarda de uma recusa", () => {
  it("status, código e a mensagem do Asaas", () => {
    expect(recusaDe(asaas(400, "invalid_action", "Transação não autorizada. Verifique os dados do cartão."))).toEqual({
      status: 400, codigo: "invalid_action", motivo: "Transação não autorizada. Verifique os dados do cartão.",
    });
  });
  it("nenhum número de cartão, documento, CEP, telefone ou e-mail passa", () => {
    for (const s of ["4111 1111 1111 1111", "4111111111111111", "111.444.777-35", "01310-100", "(11) 98765-4321", "11.222.333/0001-81", "dono@exemplo-teste.invalid"]) {
      const { motivo } = recusaDe(asaas(400, "x", `O dado ${s} é inválido.`));
      expect(motivo, s).toMatch(/^O dado .*••• é inválido\.$/);
      expect(motivo, s).not.toMatch(/\d{3}|@/);
    }
  });
  it("falha que não é do Asaas: nada do texto do erro é guardado", () => {
    expect(recusaDe(new Error("fetch failed 4111111111111111"))).toEqual({ status: null, codigo: null, motivo: SEM_RESPOSTA });
  });
  it("sem descrição e mensagem gigante cabem na tabela", () => {
    expect(recusaDe(new ErroAsaas(500, [], ""))).toEqual({ status: 500, codigo: null, motivo: "HTTP 500" });
    expect(recusaDe(asaas(400, "c".repeat(99), "a ".repeat(400))).motivo.length).toBeLessThanOrEqual(300);
    expect(recusaDe(asaas(400, "c".repeat(99), "a")).codigo).toHaveLength(60);
  });
});

it("diz à equipe o que fazer (mensagens reais do Asaas de teste)", () => {
  const f = (motivo: string, status: number | null = 400) => oQueFazer({ status, codigo: null, motivo });
  expect(f("Transação não autorizada. Verifique os dados do cartão de crédito e tente novamente.")).toMatch(/banco não aprovou/);
  expect(f("O CEP informado é inválido.")).toMatch(/CEP/);
  expect(f("O código de segurança é inválido.")).toMatch(/código de trás/);
  expect(f("Informe o email do titular do cartão.")).toMatch(/e-mail/);
  expect(f("x", 401)).toMatch(/nossa conta no Asaas/);
  expect(f(SEM_RESPOSTA, null)).toMatch(/mais tarde/);
});

describe("a lista do painel", () => {
  const conta = (id: string, d: Partial<ContaDoCartao> = {}): ContaDoCartao => ({
    id, nome: `Loja ${id}`, telefone: "5511987654321", acesso: "pendente", bloqueado: false,
    assinatura_status: null, cartao_tentativas: 0, cartao_tentativa_em: null, ...d,
  });
  const recusa = (restaurante_id: string, criado_em: string, motivo = "Não autorizada.") => ({ restaurante_id, criado_em, motivo, status: 400, codigo: null });

  it("uma linha por loja, com a última recusa e quantas foram; a mais recente primeiro", () => {
    const l = lojasComRecusa([conta("a"), conta("b"), conta("c")], [
      recusa("a", "2027-01-01T10:00:00Z", "primeira"), recusa("a", "2027-01-01T11:00:00+00:00", "última"), recusa("b", "2027-01-02T10:00:00Z"),
    ]);
    expect(l.map((x) => [x.id, x.vezes, x.motivo])).toEqual([["b", 1, "Não autorizada."], ["a", 2, "última"]]);
  });
  it("quem tentou antes desta versão aparece, sem motivo", () => {
    const [l] = lojasComRecusa([conta("a", { cartao_tentativas: 3, cartao_tentativa_em: "2026-12-29T19:00:00Z" })], []);
    expect(l).toMatchObject({ vezes: 3, motivo: null });
    expect(l.fazer).toMatch(/qual mensagem/);
  });
  it("quem conseguiu assinar, a cortesia e a bloqueada ficam de fora", () => {
    const r = [recusa("a", "2027-01-01T10:00:00Z")];
    for (const d of [{ assinatura_status: "teste" }, { assinatura_status: "ativa" }, { acesso: "liberado" }, { bloqueado: true }]) {
      expect(lojasComRecusa([conta("a", d)], r)).toEqual([]);
    }
  });
  it("sem WhatsApp não há link; com, a mensagem avisa para não mandar dado do cartão", () => {
    const r = [recusa("a", "2027-01-01T10:00:00Z")];
    expect(lojasComRecusa([conta("a", { telefone: null })], r)[0].link).toBeNull();
    expect(decodeURIComponent(lojasComRecusa([conta("a")], r)[0].link!)).toMatch(/5511987654321.*nenhum dado do cartão/);
  });
});
