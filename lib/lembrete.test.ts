import { describe, expect, it } from "vitest";
import {
  amanha, depoisDeMostrar, deveLembrar, etapaParada, linkChamar, mensagemPara, numeroWhatsApp, ordenarParadas, textoFaltam,
  type ContaParada, type LojaParada,
} from "./lembrete";

const CRIADA = "2027-01-01T15:00:00Z"; // 12:00 em Brasília
const dia = (n: number, hora = "15:00") => new Date(Date.parse(`2027-01-01T${hora}:00Z`) + n * 86_400_000);
const FALTA = { montados: 2, total: 10 };
const conta = (lembrete_adiado_ate: string | null = null) => ({ created_at: CRIADA, lembrete_adiado_ate });

describe("quando lembrar", () => {
  it("só a partir do dia 2", () => {
    expect([0, 1, 2, 5, 10].map((d) => deveLembrar(conta(), FALTA, dia(d)))).toEqual([false, false, true, true, true]);
  });
  it("dia 5 com 2 de 10: uma vez no dia", () => {
    const mostrou = depoisDeMostrar(CRIADA, dia(5));
    expect(deveLembrar(conta(mostrou), FALTA, dia(5, "23:00"))).toBe(false);
  });
  it("três vezes no total: dias 2, 5 e 10", () => {
    let adiado: string | null = null;
    const vistos: number[] = [];
    for (let d = 0; d <= 60; d++) {
      if (!deveLembrar(conta(adiado), FALTA, dia(d))) continue;
      vistos.push(d);
      adiado = depoisDeMostrar(CRIADA, dia(d));
    }
    expect(vistos).toEqual([2, 5, 10]);
  });
  it("quem só volta no dia 7 vê no 7 e no 10", () => {
    const depois = depoisDeMostrar(CRIADA, dia(7));
    expect([8, 9, 10].map((d) => deveLembrar(conta(depois), FALTA, dia(d)))).toEqual([false, false, true]);
  });
  it("“Me lembre amanhã” esconde até o dia seguinte, no relógio de Brasília", () => {
    const ate = amanha(new Date("2027-01-06T23:30:00Z")); // 20:30 do dia 6
    expect(ate).toBe("2027-01-07T03:00:00.000Z");
    expect(deveLembrar(conta(ate), FALTA, new Date("2027-01-07T02:59:00Z"))).toBe(false); // 23:59 do dia 6
    expect(deveLembrar(conta(ate), FALTA, new Date("2027-01-07T03:00:00Z"))).toBe(true);
  });
  it("10 de 10 nunca aparece; conta sem número também não", () => {
    expect(deveLembrar(conta(), { montados: 10, total: 10 }, dia(5))).toBe(false);
    expect(deveLembrar(conta(), null, dia(5))).toBe(false);
    expect(deveLembrar({ created_at: null, lembrete_adiado_ate: null }, FALTA, dia(5))).toBe(false);
  });
  it("texto", () => {
    expect(textoFaltam(FALTA)).toBe("Faltam 8 dos seus 10 itens");
    expect(textoFaltam({ montados: 9, total: 10 })).toBe("Falta 1 dos seus 10 itens");
  });
});

describe("em que etapa parou", () => {
  const cfg = { cobrancaAtiva: true, etapasEmOrdemDesde: "2026-12-29T00:00:00Z" };
  const c = (x: Partial<ContaParada> = {}): ContaParada => ({
    acesso: "liberado", acesso_ate: null, bloqueado: false, created_at: CRIADA, insumos_concluidos_em: CRIADA, copos_mes: 300,
    itens_cardapio: 10, insumos: 12, montados: 10, total: 10, ...x,
  });
  const e = (x: Partial<ContaParada>) => etapaParada(c(x), cfg, dia(5));
  it("na ordem do app", () => {
    expect(e({ acesso: "pendente" })).toBe("assinatura");
    expect(e({ insumos: 0 })).toBe("compra");
    expect(e({ insumos_concluidos_em: null })).toBe("compra");
    expect(e({ montados: 4 })).toBe("copos");
    expect(e({ copos_mes: null })).toBe("loja");
    expect(e({})).toBeNull();
  });
  it("conta que não disse o número só para nos copos se não montou nenhum", () => {
    expect(e({ itens_cardapio: null, montados: 2, total: 5 })).toBeNull();
    expect(e({ itens_cardapio: null, montados: 0, total: 5 })).toBe("copos");
  });
  it("bloqueada e assinatura vencida não entram", () => {
    expect(e({ bloqueado: true, insumos: 0 })).toBeNull();
    expect(e({ acesso: "pendente", acesso_ate: "2027-01-02T00:00:00Z", insumos: 0 })).toBeNull();
  });
});

describe("painel", () => {
  const l = (x: Partial<LojaParada> = {}): LojaParada => ({
    id: "1", nome: "Açaí da Praça", telefone: "5511987654321", etapa: "copos", dias: 5, insumos: 10, montados: 2, total: 10,
    declarou: true, pediuAjudaEm: null, chamada: null, ...x,
  });
  it("pediu ajuda, depois mais dias, depois menos itens", () => {
    const ordem = ordenarParadas([l({ id: "a", dias: 3 }), l({ id: "b", dias: 9, montados: 5 }), l({ id: "c", dias: 9, montados: 1 }), l({ id: "d", dias: 2, pediuAjudaEm: CRIADA })]);
    expect(ordem.map((x) => x.id)).toEqual(["d", "c", "b", "a"]);
  });
  it("sem telefone, ou telefone que não serve: sem link", () => {
    expect([null, "", "123", "11987654321", "5501987654321"].map(numeroWhatsApp)).toEqual([null, null, null, null, null]);
    expect(linkChamar(l({ telefone: null }))).toBeNull();
    expect(numeroWhatsApp("5511987654321")).toBe("5511987654321");
  });
  it("a mensagem fala da etapa certa e vai inteira no link", () => {
    expect(mensagemPara(l())).toContain("2 dos seus 10 itens");
    expect(mensagemPara(l({ pediuAjudaEm: CRIADA }))).toContain("pediu ajuda");
    expect(decodeURIComponent(linkChamar(l())!.split("?text=")[1])).toBe(mensagemPara(l()));
  });
});
