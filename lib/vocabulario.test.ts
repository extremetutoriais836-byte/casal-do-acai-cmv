import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AJUDAS } from "./ajuda";
import type { FichaRow } from "./cardapio";
import { categoriaPeloNome, categoriasDoNicho } from "./categorias";
import { paraLinha, perguntaRendimento } from "./compra";
import { fichaDuplicada, itensDuplicados } from "./duplicar";
import { mensagemPara, type LojaParada } from "./lembrete";
import { copoDoPlanejado, textoMontar } from "./progresso";
import { conferirInsumo, conferirItem, conferirProduto, deInsumoSalvo } from "./sanidade";
import type { PayloadTemplate } from "./templates";
import { passosDoTour } from "./tour";
import { falar, nichoDe, NICHOS, vocabulario, VOCABULARIOS } from "./vocabulario";

const { acaiteria, hamburgueria, pizzaria } = VOCABULARIOS;

/** Todo texto com marca que as telas usam. */
function textosDasTelas(): string[] {
  const pastas = ["app", "components", "lib"];
  const arquivos = pastas.flatMap((p) =>
    (readdirSync(p, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !f.includes(".test.")).map((f) => join(p, f))
  );
  return arquivos
    .filter((f) => !f.endsWith("vocabulario.ts"))
    .flatMap((f) => [...readFileSync(f, "utf8").matchAll(/"([^"\n]*\{[^"\n$]*\}[^"\n]*)"/g)].map((m) => m[1]))
    .filter((t) => /\{(copos?|Copos?|[^{}|]+\|[^{}|]+)\}/.test(t));
}

describe("falar", () => {
  it("troca a palavra e o gênero", () => {
    const s = "{Quantos|Quantas} {copos} você vende? {Copo} d{o|a} {copo}.";
    expect(falar(acaiteria, s)).toBe("Quantos copos você vende? Copo do copo.");
    expect(falar(hamburgueria, s)).toBe("Quantos lanches você vende? Lanche do lanche.");
    expect(falar(pizzaria, s)).toBe("Quantas pizzas você vende? Pizza da pizza.");
  });

  it("nenhum texto das telas sobra com marca, nem fala de copo ou açaí fora da açaiteria", () => {
    const textos = [
      ...textosDasTelas(),
      ...Object.values(AJUDAS).flatMap((a) => [a.titulo, a.texto]),
    ];
    expect(textos.length).toBeGreaterThan(80);
    for (const n of NICHOS) {
      const v = VOCABULARIOS[n];
      const prontos = [
        ...textos.map((t) => falar(v, t)),
        ...(["completo", "inicio", "depois"] as const).flatMap((p) => passosDoTour(p, v).flatMap((x) => [x.titulo, x.texto, ...x.alvos.map((a) => a.texto ?? "")])),
      ];
      for (const t of prontos) {
        expect(t).not.toMatch(/[{}]|undefined/);
        if (n !== "acaiteria") expect(t, n).not.toMatch(/\bcopos?\b|a[çc]a[íi]/i);
      }
      if (n !== "acaiteria") {
        expect(Object.values(v).join(" "), n).not.toMatch(/\bcopos?\b|a[çc]a[íi]/i);
      }
    }
  });

  it("na açaiteria, os textos de sempre", () => {
    expect(falar(acaiteria, AJUDAS.embalagem.texto)).toBe(
      "O que vai em cada copo: copo, tampa, colher. O que vai em cada pedido, como a sacola, também entra. Se saem dois copos em cada sacola, conte 0,5 sacola em cada um."
    );
    expect(passosDoTour("completo")[1].texto).toBe(
      "Comece aqui: “Usar o cardápio padrão” cria 14 ingredientes e 4 copos de açaí. Depois é só trocar pelos preços da sua última compra."
    );
  });

  it("conta sem resposta é açaiteria", () => {
    expect([null, undefined, "", "japonês", 3].map(nichoDe)).toEqual(Array(5).fill("acaiteria"));
    expect(vocabulario("marmitaria").copo).toBe("marmita");
  });
});

describe("cadastro por tipo de loja", () => {
  it("reconhece os ingredientes de lanche", () => {
    const c = (n: string) => categoriaPeloNome(n, "hamburgueria");
    expect(["Pão de hambúrguer", "Hambúrguer 150 g", "Caixa de hambúrguer", "Molho de tomate", "Tomate", "Cheddar", "Bacon", "Sacola"].map(c)).toEqual([
      "pao", "carne", "embalagem", "molho", "verdura", "queijo", "carne", "embalagem",
    ]);
  });
  it("na açaiteria nada muda de categoria", () => {
    expect(["Pão", "Carne", "Alface", "Molho", "Caixa de isopor", "Requeijão"].map((n) => categoriaPeloNome(n))).toEqual(Array(6).fill(null));
    expect(categoriasDoNicho("acaiteria")).not.toContain("carne");
    expect(categoriasDoNicho("hamburgueria")).not.toContain("gelado");
  });
  it("lanche sem carne pergunta, com a palavra certa; açaiteria não ganha pergunta nova", () => {
    const item = (nomeInsumo: string) => ({ nomeInsumo, unidadeInsumo: "g" as const, quantidade: 100 });
    const p = (itens: string[]) => ({ tamanhoMl: null, itens: itens.map(item) });
    expect(conferirProduto(p(["Queijo"]), "hamburgueria").map((a) => a.codigo)).toEqual(["sem_principal"]);
    expect(conferirProduto(p(["Carne", "Queijo"]), "hamburgueria")).toEqual([]);
    expect(conferirProduto(p(["Queijo"]), "marmitaria")[0].mensagem).toBe("Esta marmita não tem carne. Está certo?");
    expect(conferirProduto(p(["Massa"]), "pizzaria")[0].mensagem).toBe("Esta pizza não tem queijo. Está certo?");
    expect(conferirProduto(p(["Queijo"]), "outro")).toEqual([]);
    expect(conferirProduto(p(["Queijo"])).map((a) => a.codigo)).toEqual(["sem_base_gelada"]);
    expect(conferirItem({ ...item("Queijo"), quantidade: 0.5 }, { nicho: "hamburgueria" })[0].mensagem).toContain("neste lanche?");
  });
  it("item planejado só ganha 'Copo de açaí' na açaiteria", () => {
    expect(copoDoPlanejado("500 ml")).toEqual({ nome: "Copo de açaí 500 ml", tamanhoMl: 500 });
    expect(copoDoPlanejado("500 ml", hamburgueria)).toEqual({ nome: "500 ml", tamanhoMl: null });
    expect(textoMontar("500 ml", hamburgueria)).toBe("Montar: 500 ml");
  });
  it("mensagem da equipe fala a língua da loja", () => {
    const l = { nome: "Loja", telefone: null, etapa: "loja", declarou: false, montados: 0, total: 0, insumos: 1, pediuAjudaEm: null } as unknown as LojaParada;
    expect(mensagemPara(l)).toContain("Seus copos já estão montados. Falta dizer quanto você gasta e quantos copos vende por mês");
    expect(mensagemPara({ ...l, nicho: "pizzaria" })).toContain("Suas pizzas já estão montadas. Falta dizer quanto você gasta e quantas pizzas vende");
  });
});

/** Os catálogos e os nomes de cada seed. Os custos são conferidos no próprio SQL (testes/seed_cardapios_depois.sql). */
describe("cardápios modelo", () => {
  const ler = (f: string) => readFileSync(f, "utf8");
  const json = (t: string) => JSON.parse(t) as PayloadTemplate["catalogo"];
  const hamb = ler("seed_cardapio_hamburgueria.sql");
  const mp = ler("seed_cardapio_marmita_pizza.sql");
  const doNicho = (n: string) => mp.match(new RegExp(`\\('${n}', '(\\[[\\s\\S]*?\\])'::jsonb\\)`))![1];
  const modelos = [
    { v: hamburgueria, catalogo: json(hamb.match(/values \('(\[[\s\S]*?\])'::jsonb\)/)![1]), nomes: [...hamb.matchAll(/^ {4}\('([^']+)', +\d,/gm)].map((m) => m[1]) },
    ...(["marmitaria", "pizzaria"] as const).map((n) => ({
      v: VOCABULARIOS[n],
      catalogo: json(doNicho(n)),
      nomes: [...mp.matchAll(new RegExp(`\\('${n}', '([^']+)', +\\d`, "g"))].map((m) => m[1]),
    })),
  ];

  it("têm o que os textos prometem, e as sugestões são os próprios itens", () => {
    for (const { v, catalogo, nomes } of modelos) {
      expect(v.padraoCria).toContain(`cria ${catalogo.length} ingredientes e ${nomes.length} ${v.copos}`);
      expect(v.padraoTraz).toContain(`traz ${catalogo.length} ingredientes`);
      expect(v.padraoPronto).toContain(`${nomes.length} ${v.copos}`);
      for (const n of nomes) expect(v.sugestoes).toContain(n);
    }
  });
  it("categoria e preço de exemplo não geram pergunta nenhuma", () => {
    for (const { v, catalogo } of modelos) {
      for (const i of catalogo) {
        expect(categoriaPeloNome(i.nome, v.nicho), i.nome).toBe(i.categoria);
        const alertas = conferirInsumo(
          deInsumoSalvo({
            nome: i.nome, preco_pago: i.preco, quantidade_embalagem: i.quantidade, unidade_medida: i.unidade, como_compra: i.como_compra, categoria: i.categoria,
            compra_quantidade: i.compra?.quantidade, compra_unidade: i.compra?.unidade, rendimento_origem: i.compra ? "estimado" : null,
          }),
          { nicho: v.nicho }
        );
        expect(alertas.filter((a) => a.nivel !== "informa"), i.nome).toEqual([]);
      }
    }
  });
  it("o mesmo ingrediente tem o mesmo preço em todos: senão 'preço de exemplo' falharia", () => {
    const precos = new Map<string, number>();
    for (const i of modelos.flatMap((m) => m.catalogo)) expect(precos.set(i.nome, precos.get(i.nome) ?? i.preco).get(i.nome), i.nome).toBe(i.preco);
  });
  it("arroz e carne perguntam o peso pronto, sem obrigar; editar não perde o rendimento", () => {
    const kg = { quantidade: 1, unidade: "kg" as const };
    expect(perguntaRendimento("grao", kg, "g")).toMatchObject({ texto: "Quanto rende depois de cozido?", obrigatoria: false });
    expect(perguntaRendimento("carne", kg, "g")).toMatchObject({ obrigatoria: false });
    expect(perguntaRendimento("seco", kg, "g")).toBeNull();
    // Números do plano: R$ 5,33 e R$ 0,24 por 100 g.
    const por100 = (preco: number, rende: number) =>
      (preco / paraLinha({ nome: "x", categoria: "grao", preco, compra: kg, unidadeUso: "kg", rendimento: { quantidade: rende, unidade: "g" } })!.quantidade_embalagem) / 10;
    expect(por100(40, 750)).toBeCloseTo(5.33, 2);
    expect(por100(6, 2500)).toBeCloseTo(0.24, 2);
  });
});

describe("duplicar", () => {
  it("mesmos ingredientes e regras; sem preço, respostas nem vínculo com o modelo", () => {
    const f: FichaRow = {
      id: "a", nome_prato: "X", preco_venda: 20, tamanho_ml: 300, adicionais_gratis_max: 3, adicionais_media_qtd: 2, adicional_repete: true,
      meta_lucro: 5, ordem: 1, origem_template: "Copo de açaí 300 ml", alertas_confirmados: ["x"],
      itens: [{ id: "i", insumo_id: "u", quantidade_utilizada: 0.16, tipo: "adicional_gratis", quase_sempre: true }],
    };
    expect(fichaDuplicada(f, "loja", "Y", 7)).toEqual({
      restaurante_id: "loja", nome_prato: "Y", preco_venda: 0, tamanho_ml: 300, adicionais_gratis_max: 3, adicionais_media_qtd: 2, adicional_repete: true, meta_lucro: 5, regra_combo: "soma", ordem: 7,
    });
    expect(itensDuplicados(f, "b")).toEqual([{ ficha_tecnica_id: "b", insumo_id: "u", quantidade_utilizada: 0.16, tipo: "adicional_gratis", quase_sempre: true }]);
  });
});
