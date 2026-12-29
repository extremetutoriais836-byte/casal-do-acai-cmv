import { describe, it, expect } from "vitest";
import {
  alertasPendentes,
  confirmarAlerta,
  conferirInsumo,
  conferirItem,
  conferirProduto,
  deInsumoSalvo,
  faixaPara,
  FAIXAS_INSUMO_PADRAO,
  lerMedidaDoTexto,
  mesclarFaixas,
  podeSalvar,
  quantidadeAproveitavel,
  unidadeDaFaixa,
  type CadastroInsumo,
} from "./sanidade";
import { custoPorBase } from "./unidades";

const codigos = (a: { codigo: string }[]) => a.map((x) => x.codigo);

const banana: CadastroInsumo = {
  nome: "Banana",
  preco: 9.99,
  compra: { quantidade: 12, unidade: "un" },
  unidadeUso: "kg",
  rendimento: { quantidade: 900, unidade: "g" },
  rendimentoOrigem: "medido",
};

describe("conferirInsumo: bloqueios", () => {
  it("preço vazio, zero ou negativo bloqueia", () => {
    for (const preco of [null, 0, -5, Number.NaN]) {
      const a = conferirInsumo({ ...banana, preco });
      expect(codigos(a)).toContain("preco_invalido");
      expect(podeSalvar(a)).toBe(false);
    }
  });

  it("dúzia sem peso não salva e abre o campo do peso", () => {
    const a = conferirInsumo({ nome: "Banana", preco: 9.99, compra: { quantidade: 1, unidade: "duzia" }, unidadeUso: "kg" });
    expect(codigos(a)).toEqual(["precisa_peso"]);
    expect(a[0].campo).toBe("peso");
    expect(podeSalvar(a)).toBe(false);
  });

  it("caixa de 10 L de açaí sem peso não salva", () => {
    const a = conferirInsumo({ nome: "Açaí", preco: 110, compra: { quantidade: 10, unidade: "L" }, unidadeUso: "kg" });
    expect(codigos(a)).toEqual(["precisa_peso"]);
  });

  it("açaí em litro é aceito (V3): 10 L por R$ 110 não pergunta, por R$ 420 pergunta", () => {
    const em10L = (preco: number) =>
      conferirInsumo({ nome: "Açaí", preco, compra: { quantidade: 10, unidade: "L" }, unidadeUso: "L" });
    expect(em10L(110)).toEqual([]);
    expect(codigos(em10L(420))).toEqual(["custo_fora_da_faixa"]);
    expect(em10L(420)[0].mensagem).toContain("o litro");
  });

  it("pacote de copos pede quantas unidades vêm", () => {
    const pacote: CadastroInsumo = { nome: "Copo 300 ml", preco: 45, compra: { quantidade: 1, unidade: "pacote" }, unidadeUso: "un" };
    const a = conferirInsumo(pacote);
    expect(codigos(a)).toEqual(["precisa_unidades"]);
    expect(a[0].mensagem).toBe("Quantas unidades vêm?");
    expect(podeSalvar(a)).toBe(false);
  });

  it("pacote de 50 copos por R$ 45,00 = R$ 0,90 cada", () => {
    const pacote: CadastroInsumo = {
      nome: "Copo 300 ml", preco: 45, compra: { quantidade: 1, unidade: "pacote" }, unidadeUso: "un",
      rendimento: { quantidade: 50, unidade: "un" },
    };
    expect(conferirInsumo(pacote)).toEqual([]);
    const q = quantidadeAproveitavel(pacote);
    expect(q.ok && custoPorBase(45, q.valor, "un")).toEqual({ valor: 0.9, por: "un" });
  });
});

describe("conferirInsumo: perguntas", () => {
  it("banana certa (12 un, R$ 9,99, rendeu 900 g) não pergunta nada", () => {
    expect(conferirInsumo(banana)).toEqual([]);
  });

  it("banana errada (12 g por R$ 9,99 = R$ 832,50/kg) pergunta pela faixa", () => {
    const a = conferirInsumo(deInsumoSalvo({ nome: "Banana", preco_pago: 9.99, quantidade_embalagem: 12, unidade_medida: "g" }));
    expect(codigos(a)).toEqual(["custo_fora_da_faixa"]);
    expect(a[0].nivel).toBe("pergunta");
    expect(a[0].mensagem).toContain("832,50");
    expect(a[0].mensagem).toContain("alto");
    expect(podeSalvar(a)).toBe(true); // faixa só pergunta, nunca bloqueia
  });

  it("leite condensado a R$ 3.333 o quilo pergunta", () => {
    const a = conferirInsumo(deInsumoSalvo({ nome: "Leite condensado", preco_pago: 10, quantidade_embalagem: 3, unidade_medida: "g" }));
    expect(codigos(a)).toContain("custo_fora_da_faixa");
  });

  it("ingrediente sem categoria reconhecida não tem limite", () => {
    const a = conferirInsumo(deInsumoSalvo({ nome: "Xyz especial", preco_pago: 9999, quantidade_embalagem: 1, unidade_medida: "g" }));
    expect(a).toEqual([]);
  });

  it("calda usa a unidade escolhida: faixa em R$/L para calda em litro", () => {
    const emL = conferirInsumo(deInsumoSalvo({ nome: "Calda de chocolate", preco_pago: 200, quantidade_embalagem: 1, unidade_medida: "L" }));
    expect(codigos(emL)).toEqual(["custo_fora_da_faixa"]);
    expect(emL[0].mensagem).toContain("o litro");
    const ok = conferirInsumo(deInsumoSalvo({ nome: "Calda de chocolate", preco_pago: 25, quantidade_embalagem: 1, unidade_medida: "L" }));
    expect(ok).toEqual([]);
  });

  it("'Como você compra' com 10 kg e quantidade 1 kg pergunta", () => {
    const a = conferirInsumo(
      deInsumoSalvo({ nome: "Açaí", preco_pago: 98, quantidade_embalagem: 1, unidade_medida: "kg", como_compra: "caixa 10 kg" })
    );
    expect(codigos(a)).toContain("compra_contradiz");
  });

  it("'fardo 5.000 un' com 5000 un não pergunta (a leitura ambígua serve)", () => {
    const a = conferirInsumo(
      deInsumoSalvo({ nome: "Saco kraft", preco_pago: 1000, quantidade_embalagem: 5000, unidade_medida: "un", como_compra: "fardo 5.000 un" })
    );
    expect(a).toEqual([]);
  });

  it("rendeu mais do que comprou pergunta", () => {
    const a = conferirInsumo({
      nome: "Morango", preco: 20, compra: { quantidade: 1, unidade: "kg" }, unidadeUso: "kg",
      rendimento: { quantidade: 1.2, unidade: "kg" },
    });
    expect(codigos(a)).toContain("rendeu_mais");
  });

  it("peso estimado só informa", () => {
    const a = conferirInsumo({ ...banana, rendimentoOrigem: "estimado" });
    expect(a.map((x) => [x.codigo, x.nivel])).toEqual([["peso_estimado", "informa"]]);
    expect(alertasPendentes(a, [])).toEqual([]);
  });
});

describe("confirmação", () => {
  const errado = deInsumoSalvo({ nome: "Banana", preco_pago: 9.99, quantidade_embalagem: 12, unidade_medida: "g" });

  it("'Está certo' some com a pergunta", () => {
    const a = conferirInsumo(errado);
    const confirmados = confirmarAlerta([], a[0]);
    expect(alertasPendentes(conferirInsumo(errado), confirmados)).toEqual([]);
    expect(confirmarAlerta(confirmados, a[0])).toEqual(confirmados); // não repete
  });

  it("volta a perguntar se preço, quantidade, rendimento ou unidade mudar", () => {
    const confirmados = confirmarAlerta([], conferirInsumo(errado)[0]);
    const variacoes: CadastroInsumo[] = [
      { ...errado, preco: 9.98 },
      { ...errado, compra: { quantidade: 11, unidade: "g" } },
      { ...errado, rendimento: { quantidade: 11, unidade: "g" } },
    ];
    for (const v of variacoes) expect(alertasPendentes(conferirInsumo(v), confirmados).length).toBeGreaterThan(0);
  });

  it("mudar o nome ou o texto livre não faz perguntar de novo", () => {
    const confirmados = confirmarAlerta([], conferirInsumo(errado)[0]);
    expect(alertasPendentes(conferirInsumo({ ...errado, nome: "Banana prata" }), confirmados)).toEqual([]);
  });

  it("bloqueio nunca é confirmável", () => {
    const a = conferirInsumo({ ...banana, preco: 0 });
    expect(confirmarAlerta([], a[0])).toEqual([]);
    expect(alertasPendentes(a, [a[0].chave])).toHaveLength(1);
  });
});

describe("conferirItem", () => {
  it("0,04 g de banana em copo de 500 ml: você quis dizer 40 g?", () => {
    const a = conferirItem({ nomeInsumo: "Banana", unidadeInsumo: "g", quantidade: 0.04 }, { tamanhoMl: 500 });
    expect(codigos(a)).toEqual(["item_quase_zero"]);
    expect(a[0].mensagem).toBe("0,04 g de banana. Você quis dizer 40 g?");
    expect(a[0].sugestao).toBeCloseTo(40, 10);
  });

  it("0,51 g em copo de 400 ml só pergunta: 510 g não cabe", () => {
    const a = conferirItem({ nomeInsumo: "Leite condensado", unidadeInsumo: "g", quantidade: 0.51 }, { tamanhoMl: 400 });
    expect(a[0].mensagem).toBe("0,51 g de leite condensado. Quantos gramas vão neste copo?");
    expect(a[0].sugestao).toBeUndefined();
  });

  it("copo sem tamanho: pergunta, sem sugerir número", () => {
    const a = conferirItem({ nomeInsumo: "Banana", unidadeInsumo: "g", quantidade: 0.04 });
    expect(codigos(a)).toEqual(["item_quase_zero"]);
    expect(a[0].sugestao).toBeUndefined();
  });

  it("0,036 g em ingrediente de kg também pergunta", () => {
    const a = conferirItem({ nomeInsumo: "Leite condensado", unidadeInsumo: "kg", quantidade: 0.000036 });
    expect(codigos(a)).toEqual(["item_quase_zero"]);
  });

  it("40 g gravado como 0,04 kg está certo", () => {
    expect(conferirItem({ nomeInsumo: "Banana", unidadeInsumo: "kg", quantidade: 0.04 })).toEqual([]);
  });

  it("embalagem e unidade não entram", () => {
    expect(conferirItem({ nomeInsumo: "Copo 300 ml", unidadeInsumo: "un", quantidade: 1 })).toEqual([]);
  });

  it("quantidade zero bloqueia", () => {
    expect(podeSalvar(conferirItem({ nomeInsumo: "Banana", unidadeInsumo: "g", quantidade: 0 }))).toBe(false);
  });
});

describe("conferirProduto", () => {
  const acai = { nomeInsumo: "Açaí", unidadeInsumo: "kg" as const, quantidade: 0.16 };
  it("copo de 300 ml com 170 g na base está ok", () => {
    const a = conferirProduto({ tamanhoMl: 300, itens: [acai, { nomeInsumo: "Leite em pó", unidadeInsumo: "kg", quantidade: 0.01 }] });
    expect(a).toEqual([]);
  });

  it("soma fora de 0,4 a 1,3 vez o tamanho pergunta", () => {
    expect(codigos(conferirProduto({ tamanhoMl: 500, itens: [{ ...acai, quantidade: 0.1 }] }))).toEqual(["soma_fora_do_tamanho"]);
    expect(codigos(conferirProduto({ tamanhoMl: 300, itens: [{ ...acai, quantidade: 0.5 }] }))).toEqual(["soma_fora_do_tamanho"]);
  });

  it("adicional grátis fica fora da soma", () => {
    const a = conferirProduto({
      tamanhoMl: 300,
      itens: [acai, { nomeInsumo: "Granola", unidadeInsumo: "kg", quantidade: 1, tipo: "adicional_gratis" }],
    });
    expect(a).toEqual([]);
  });

  it("açaiteria sem açaí, cupuaçu ou sorvete pergunta", () => {
    const a = conferirProduto({ tamanhoMl: null, itens: [{ nomeInsumo: "Creme de ninho", unidadeInsumo: "kg", quantidade: 0.2 }] });
    expect(codigos(a)).toEqual(["sem_base_gelada"]);
    expect(conferirProduto({ tamanhoMl: null, itens: [{ nomeInsumo: "Creme de ninho", unidadeInsumo: "kg", quantidade: 0.2 }] }, "hamburgueria")).toEqual([]);
  });
});

describe("faixas", () => {
  it("cada faixa diz a unidade", () => {
    expect(unidadeDaFaixa("kg")).toBe("R$/kg");
    expect(unidadeDaFaixa("L")).toBe("R$/L");
    expect(unidadeDaFaixa("un")).toBe("R$/unidade");
    for (const f of FAIXAS_INSUMO_PADRAO) expect(["kg", "L", "un"]).toContain(f.por);
  });

  it("banana e morango têm faixa própria; outra fruta usa a geral", () => {
    expect(faixaPara("Banana prata", "fruta", "kg")).toMatchObject({ min: 3, max: 16 });
    expect(faixaPara("Morango", "fruta", "kg")).toMatchObject({ min: 10, max: 60 });
    expect(faixaPara("Kiwi", "fruta", "kg")).toMatchObject({ min: 2, max: 60 });
  });

  it("sem faixa na unidade escolhida = sem alerta", () => {
    expect(faixaPara("Mussarela", "queijo", "L")).toBeNull();
    expect(faixaPara("Xyz", null, "kg")).toBeNull();
  });

  it("config inválida cai no padrão; linha ruim é descartada", () => {
    expect(mesclarFaixas(null)).toBe(FAIXAS_INSUMO_PADRAO);
    expect(mesclarFaixas([])).toBe(FAIXAS_INSUMO_PADRAO);
    const m = mesclarFaixas([
      { categoria: "fruta", item: "Banana", por: "kg", min: 4, max: 15 },
      { categoria: "inventada", por: "kg", min: 1, max: 2 },
      { categoria: "seco", por: "kg", min: 9, max: 3 },
    ]);
    expect(m[0]).toEqual({ categoria: "fruta", item: "banana", por: "kg", min: 4, max: 15 });
    expect(m).toHaveLength(FAIXAS_INSUMO_PADRAO.length); // o que falta vem do padrão
    expect(faixaPara("Paçoca", "seco", "kg", m)).toMatchObject({ min: 8, max: 80 });
  });

  it("faixas salvas antes da linha em litro existir ganham a linha nova", () => {
    const antigas = FAIXAS_INSUMO_PADRAO.filter((f) => !(f.categoria === "gelado" && f.por === "L"));
    expect(faixaPara("Açaí", "gelado", "L", mesclarFaixas(antigas))).toMatchObject({ min: 5, max: 30 });
  });
});

describe("lerMedidaDoTexto", () => {
  it("lê número e unidade do texto da compra", () => {
    expect(lerMedidaDoTexto("caixa 10 kg")).toMatchObject({ valores: [10], unidade: "kg" });
    expect(lerMedidaDoTexto("pote 2,6 kg")).toMatchObject({ valores: [2.6], unidade: "kg" });
    expect(lerMedidaDoTexto("fardo 5.000 un")).toMatchObject({ valores: [5, 5000], unidade: "un" });
    expect(lerMedidaDoTexto("pacote")).toBeNull();
  });
});
