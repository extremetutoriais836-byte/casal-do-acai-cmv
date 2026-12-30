import { describe, it, expect, beforeEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { importarCardapioPadrao, ehPrecoDeExemplo, precosDeExemplo } from "./templates";
import { calcularCopo, type LojaCalc } from "./calculo";
import { indexarCalc, paraFichaCalc, type FichaRow, type InsumoRow } from "./cardapio";

/**
 * O importador é o código mais arriscado da v2: mexe em três tabelas, tem
 * de ser idempotente e tem de converter unidade (160 g de açaí comprado em
 * kg viram 0,16 no banco). Um banco de mentira em memória cobre essas três
 * coisas sem rede.
 *
 * O fake responde só às formas de consulta que o importador usa — se
 * alguém adicionar uma consulta nova, o teste quebra alto em vez de
 * passar por engano.
 */

const RESTAURANTE = "r1";

/* ---------------- Modelos: 2 copos, catálogo de 4 insumos ------------- */

const CATALOGO = [
  { nome: "Açaí (polpa)", preco: 98, quantidade: 10, unidade: "kg", como_compra: "caixa 10 kg" },
  { nome: "Leite condensado", preco: 9.5, quantidade: 395, unidade: "g", como_compra: "caixa 395 g" },
  { nome: "Copo 300 ml + tampa", preco: 100, quantidade: 100, unidade: "un", como_compra: "pacote 100 un" },
  { nome: "Copo 500 ml + tampa", preco: 120, quantidade: 100, unidade: "un", como_compra: "pacote 100 un" },
];

const TEMPLATES = [
  {
    nome_prato_modelo: "Copo de açaí 300 ml",
    insumos: {
      tamanho_ml: 300,
      adicionais_gratis_max: 3,
      ordem: 1,
      meta_lucro_sugerida: 5,
      catalogo: CATALOGO,
      itens: [
        { nome: "Açaí (polpa)", quantidade: 160, tipo: "base" },
        { nome: "Copo 300 ml + tampa", quantidade: 1, tipo: "base" },
        { nome: "Leite condensado", quantidade: 30, tipo: "adicional_gratis" },
      ],
    },
  },
  {
    nome_prato_modelo: "Copo de açaí 500 ml",
    insumos: {
      tamanho_ml: 500,
      adicionais_gratis_max: 3,
      ordem: 2,
      meta_lucro_sugerida: null,
      catalogo: CATALOGO,
      itens: [
        { nome: "Açaí (polpa)", quantidade: 280, tipo: "base" },
        { nome: "Copo 500 ml + tampa", quantidade: 1, tipo: "base" },
        { nome: "Leite condensado", quantidade: 40, tipo: "adicional_gratis" },
      ],
    },
  },
  // Modelo no formato ANTIGO (array): tem de ser ignorado pelo formato.
  { nome_prato_modelo: "Copo 400 ml (v1)", insumos: [{ nome: "Polpa", quantidade: 300 }] },
];

/* ---------------- Banco de mentira ----------------------------------- */

interface Banco {
  insumos: Record<string, unknown>[];
  fichas_tecnicas: Record<string, unknown>[];
  ingredientes_ficha: Record<string, unknown>[];
  restaurantes: Record<string, unknown>[];
  templates_ficha: Record<string, unknown>[];
}

let db: Banco;
let seq = 0;
const novoId = (p: string) => `${p}${++seq}`;

function fakeClient(): SupabaseClient {
  function from(tabela: keyof Banco) {
    const filtros: ((r: Record<string, unknown>) => boolean)[] = [];
    let pendentes: Record<string, unknown>[] | null = null;
    let patch: Record<string, unknown> | null = null;

    const q = {
      select() {
        return q;
      },
      eq(col: string, val: unknown) {
        filtros.push((r) => r[col] === val);
        return q;
      },
      is(col: string, val: unknown) {
        filtros.push((r) => (r[col] ?? null) === val);
        return q;
      },
      // A assinatura do PostgREST é not(coluna, operador, valor). O
      // importador só usa not(col, "is", null), então o fake implementa
      // exatamente isso: "tem valor".
      not(col: string) {
        filtros.push((r) => (r[col] ?? null) !== null);
        return q;
      },
      in(col: string, vals: unknown[]) {
        filtros.push((r) => vals.includes(r[col]));
        return q;
      },
      insert(rows: Record<string, unknown>[] | Record<string, unknown>) {
        pendentes = Array.isArray(rows) ? rows : [rows];
        return q;
      },
      update(p: Record<string, unknown>) {
        patch = p;
        return q;
      },
      // O importador faz `await` direto ou `await ....select(...)`; nos dois
      // casos cai aqui.
      then(resolve: (v: { data: unknown; error: unknown }) => unknown) {
        if (pendentes) {
          const criados = pendentes.map((r) => ({
            id: novoId(tabela.slice(0, 3)),
            ...r,
          }));
          db[tabela].push(...criados);
          return resolve({ data: criados, error: null });
        }
        if (patch) {
          const alvo = db[tabela].filter((r) => filtros.every((f) => f(r)));
          for (const r of alvo) Object.assign(r, patch);
          return resolve({ data: alvo, error: null });
        }
        const data = db[tabela].filter((r) => filtros.every((f) => f(r)));
        return resolve({ data, error: null });
      },
    };
    return q;
  }
  return { from } as unknown as SupabaseClient;
}

beforeEach(() => {
  seq = 0;
  db = {
    insumos: [],
    fichas_tecnicas: [],
    ingredientes_ficha: [],
    restaurantes: [{ id: RESTAURANTE, copo_principal: null }],
    templates_ficha: TEMPLATES.map((t) => ({ nicho: "acaiteria", ...t })),
  };
});

/* ---------------- Testes --------------------------------------------- */

describe("importarCardapioPadrao", () => {
  it("monta o cardápio do zero: insumos, copos e itens", async () => {
    const r = await importarCardapioPadrao(fakeClient(), RESTAURANTE);

    expect(r.insumosCriados).toBe(4);
    expect(r.insumosReaproveitados).toBe(0);
    expect(r.fichasCriadas).toBe(2);
    expect(r.itensCriados).toBe(6);

    expect(db.insumos).toHaveLength(4);
    expect(db.fichas_tecnicas).toHaveLength(2);
    expect(db.ingredientes_ficha).toHaveLength(6);
  });

  it("ignora os modelos no formato antigo (array)", async () => {
    await importarCardapioPadrao(fakeClient(), RESTAURANTE);
    const nomes = db.fichas_tecnicas.map((f) => f.nome_prato);
    expect(nomes).not.toContain("Copo 400 ml (v1)");
    expect(nomes).toHaveLength(2);
  });

  it("grava a quantidade na unidade de COMPRA do insumo", async () => {
    await importarCardapioPadrao(fakeClient(), RESTAURANTE);
    const idAcai = db.insumos.find((i) => i.nome === "Açaí (polpa)")!.id;
    const idLeite = db.insumos.find((i) => i.nome === "Leite condensado")!.id;
    const idCopo = db.insumos.find((i) => i.nome === "Copo 300 ml + tampa")!.id;

    const doCopo300 = db.ingredientes_ficha.filter(
      (l) =>
        l.ficha_tecnica_id ===
        db.fichas_tecnicas.find((f) => f.tamanho_ml === 300)!.id
    );

    // açaí comprado em kg: 160 g -> 0,16
    expect(doCopo300.find((l) => l.insumo_id === idAcai)!.quantidade_utilizada).toBeCloseTo(0.16, 9);
    // leite condensado comprado em g: 30 g -> 30
    expect(doCopo300.find((l) => l.insumo_id === idLeite)!.quantidade_utilizada).toBeCloseTo(30, 9);
    // copo em un: 1 -> 1
    expect(doCopo300.find((l) => l.insumo_id === idCopo)!.quantidade_utilizada).toBeCloseTo(1, 9);
  });

  it("marca base e adicional_gratis corretamente", async () => {
    await importarCardapioPadrao(fakeClient(), RESTAURANTE);
    const base = db.ingredientes_ficha.filter((l) => l.tipo === "base");
    const adic = db.ingredientes_ficha.filter((l) => l.tipo === "adicional_gratis");
    expect(base).toHaveLength(4); // 2 por copo
    expect(adic).toHaveLength(2); // 1 por copo
  });

  it("grava tamanho, limite de adicionais, ordem e origem", async () => {
    await importarCardapioPadrao(fakeClient(), RESTAURANTE);
    const f = db.fichas_tecnicas.find((x) => x.tamanho_ml === 300)!;
    expect(f.adicionais_gratis_max).toBe(3);
    expect(f.ordem).toBe(1);
    expect(f.origem_template).toBe("Copo de açaí 300 ml");
    expect(f.preco_venda).toBe(0);
  });

  it("define o copo principal como o menor", async () => {
    await importarCardapioPadrao(fakeClient(), RESTAURANTE);
    const menor = db.fichas_tecnicas.find((f) => f.tamanho_ml === 300)!;
    expect(db.restaurantes[0].copo_principal).toBe(menor.id);
  });

  it("SEGUNDO clique não duplica nada", async () => {
    const c = fakeClient();
    await importarCardapioPadrao(c, RESTAURANTE);
    const antes = {
      insumos: db.insumos.length,
      fichas: db.fichas_tecnicas.length,
      itens: db.ingredientes_ficha.length,
    };

    const r2 = await importarCardapioPadrao(c, RESTAURANTE);

    expect(r2.insumosCriados).toBe(0);
    expect(r2.fichasCriadas).toBe(0);
    expect(r2.fichasJaExistiam).toBe(2);
    expect(db.insumos).toHaveLength(antes.insumos);
    expect(db.fichas_tecnicas).toHaveLength(antes.fichas);
    expect(db.ingredientes_ficha).toHaveLength(antes.itens);
  });

  it("reaproveita insumo que já existe, sem sobrescrever o preço dele", async () => {
    // O lojista já cadastrou o açaí, com o preço DELE e em caixa alta.
    db.insumos.push({
      id: "meu-acai",
      restaurante_id: RESTAURANTE,
      nome: "AÇAÍ (POLPA)",
      unidade_medida: "kg",
      preco_pago: 75,
      quantidade_embalagem: 10,
    });

    const r = await importarCardapioPadrao(fakeClient(), RESTAURANTE);

    expect(r.insumosReaproveitados).toBe(1);
    expect(r.insumosCriados).toBe(3);
    // o preço dele fica
    expect(db.insumos.find((i) => i.id === "meu-acai")!.preco_pago).toBe(75);
    // e não nasceu um segundo açaí
    expect(db.insumos.filter((i) => /açaí/i.test(String(i.nome)))).toHaveLength(1);
    // as fichas apontam para o insumo DELE
    const idsUsados = new Set(db.ingredientes_ficha.map((l) => l.insumo_id));
    expect(idsUsados.has("meu-acai")).toBe(true);
  });

  it("não sobrescreve o copo principal já escolhido", async () => {
    db.restaurantes[0].copo_principal = "escolha-do-dono";
    await importarCardapioPadrao(fakeClient(), RESTAURANTE);
    expect(db.restaurantes[0].copo_principal).toBe("escolha-do-dono");
  });

  it("sem modelos no banco, não faz nada e não quebra", async () => {
    db.templates_ficha = [];
    const r = await importarCardapioPadrao(fakeClient(), RESTAURANTE);
    expect(r.fichasCriadas).toBe(0);
    expect(db.insumos).toHaveLength(0);
  });

  it("item do copo sem insumo no catálogo é ignorado, o resto entra", async () => {
    (db.templates_ficha[0].insumos as { itens: unknown[] }).itens.push({
      nome: "Ingrediente fantasma",
      quantidade: 10,
      tipo: "base",
    });
    const r = await importarCardapioPadrao(fakeClient(), RESTAURANTE);
    expect(r.fichasCriadas).toBe(2);
    expect(r.itensCriados).toBe(6); // o fantasma não entrou
  });
});

/* ---------------- O cardápio importado dá um preço sensato ----------- */

describe("o cardápio importado alimenta o motor", () => {
  it("do import ao preço sugerido, sem conta feita na tela", async () => {
    await importarCardapioPadrao(fakeClient(), RESTAURANTE);

    const insumos = db.insumos as unknown as InsumoRow[];
    // custo_por_unidade é coluna GERADA no Postgres; o fake não gera, então
    // o teste calcula igual ao banco (preco_pago / quantidade_embalagem).
    for (const i of insumos) {
      i.custo_por_unidade = i.preco_pago / i.quantidade_embalagem;
    }

    const porId = new Map(insumos.map((i) => [i.id, i]));
    const fichaRow = {
      ...(db.fichas_tecnicas.find((f) => f.tamanho_ml === 300) as unknown as FichaRow),
      itens: db.ingredientes_ficha
        .filter(
          (l) =>
            l.ficha_tecnica_id ===
            db.fichas_tecnicas.find((f) => f.tamanho_ml === 300)!.id
        )
        .map((l) => l as unknown as FichaRow["itens"][number]),
    };

    const loja: LojaCalc = {
      modeloEntrega: "plataforma",
      taxaPlataforma: 30,
      metaLucro: 5,
      folgaPct: 10,
      gastoFixoMes: 800,
      coposMes: 400,
      metaMensal: 3000,
    };

    const r = calcularCopo(paraFichaCalc(fichaRow, porId), indexarCalc(insumos), loja);

    // açaí 160 g x 0,0098 = 1,568 | copo 1 un x 1,00 = 1,00  -> base 2,568
    expect(r.custoBase).toBeCloseTo(2.568, 6);
    // leite condensado 30 g x (9,50/395) = 0,7215 -> único adicional
    expect(r.custoAdicionais).toBeCloseTo(30 * (9.5 / 395), 6);
    expect(r.custoCopo).toBeCloseTo((2.568 + 30 * (9.5 / 395)) * 1.1, 6);
    expect(r.fixoPorCopo).toBeCloseTo(2, 9);
    expect(r.precoSugerido).toBeGreaterThan(r.piso);
    // termina em ,90
    expect(Number((r.precoSugerido % 1).toFixed(2))).toBeCloseTo(0.9, 2);
  });
});

/* ---------------- Tag "preço de exemplo" ----------------------------- */

describe("preço de exemplo", () => {
  const templates = [
    {
      nomeModelo: "Copo de açaí 300 ml",
      nicho: "acaiteria",
      tamanho_ml: 300,
      adicionais_gratis_max: 3,
      ordem: 1,
      meta_lucro_sugerida: 5,
      catalogo: CATALOGO,
      itens: [],
    },
  ];
  const exemplos = precosDeExemplo(templates);

  it("reconhece o preço que veio do template", () => {
    expect(ehPrecoDeExemplo("Açaí (polpa)", 98, exemplos)).toBe(true);
  });

  it("não liga para caixa alta/baixa", () => {
    expect(ehPrecoDeExemplo("açaí (POLPA)", 98, exemplos)).toBe(true);
  });

  it("some depois que o lojista troca o preço", () => {
    expect(ehPrecoDeExemplo("Açaí (polpa)", 75, exemplos)).toBe(false);
  });

  it("reconhece também os preços do kit da primeira versão", () => {
    expect(ehPrecoDeExemplo("Polpa de açaí", 20, exemplos)).toBe(true);
    expect(ehPrecoDeExemplo("Leite condensado", 12.5, exemplos)).toBe(true);
    expect(ehPrecoDeExemplo("Paçoca", 18, new Map())).toBe(true);
    expect(ehPrecoDeExemplo("Paçoca", 19, exemplos)).toBe(false);
  });

  it("insumo que o lojista criou nunca é marcado", () => {
    expect(ehPrecoDeExemplo("Granola caseira", 98, exemplos)).toBe(false);
  });
});
