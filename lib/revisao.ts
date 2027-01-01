/**
 * "Revisar meu cadastro" (Etapa 2D). Módulo puro: junta os alertas da
 * conta, calcula o antes e o depois e diz o que dá para desfazer.
 * Quem grava é `corrigir_insumo` / `trocar_insumo`, sempre no clique.
 */

import { calcularCopo, type LojaCalc } from "./calculo";
import { indexarCalc, paraFichaCalc, resolverReceitas, temConteudo, todosOsItens, usaInsumo, type FichaRow, type InsumoRow, type ItemRow } from "./cardapio";
import { normalizarNome } from "./categorias";
import { custoLegivel } from "./compra";
import { precoPorConferir } from "./conferencia";
import type { Nicho } from "./categorias";
import { papelDoInsumo } from "./papel";
import { VOCABULARIOS } from "./vocabulario";
import {
  alertasPendentes,
  categoriaSalva,
  conferirInsumo,
  conferirItem,
  conferirProduto,
  deInsumoSalvo,
  lerMedidaDoTexto,
  type Alerta,
  type FaixaInsumo,
} from "./sanidade";
import { comoUnidade, converter } from "./unidades";

const arredondar = (n: number, casas = 4) => Math.round(n * 10 ** casas) / 10 ** casas;

export interface UsoNoCopo {
  ficha: FichaRow;
  item: ItemRow;
}

export interface CartaoIngrediente {
  insumo: InsumoRow;
  /** Pendentes, do ingrediente e das quantidades nos copos. */
  alertas: Alerta[];
  usos: UsoNoCopo[];
  /** Quantidade provável nos copos que parecem errados, em g/ml. */
  noCopo: Record<string, number>;
  /**
   * Correção que resolve TODOS os alertas sem perguntar nada. null = só o
   * lojista sabe (abre o formulário).
   */
  proposta: { dados: Partial<InsumoRow>; itens: { id: string; quantidade?: number }[] } | null;
  /** Bloqueio (sem preço, sem quantidade) não se confirma, só se corrige. */
  podeConfirmar: boolean;
}

export interface CartaoCopo {
  ficha: FichaRow;
  alertas: Alerta[];
}

/** Copos usam a "Banana" de exemplo e o lojista cadastrou a "Banana prata". */
export interface CartaoTroca {
  de: InsumoRow;
  para: InsumoRow;
  itens: (UsoNoCopo & { quantidade: number })[];
}

export interface Revisao {
  ingredientes: CartaoIngrediente[];
  copos: CartaoCopo[];
  trocas: CartaoTroca[];
  total: number;
}

function alertasDoItem(insumo: InsumoRow, u: UsoNoCopo, nicho?: Nicho, quantidade = Number(u.item.quantidade_utilizada)): Alerta[] {
  return conferirItem(
    { nomeInsumo: insumo.nome, categoria: categoriaSalva(insumo.categoria), unidadeInsumo: comoUnidade(insumo.unidade_medida), quantidade },
    { tamanhoMl: u.ficha.tamanho_ml, nicho }
  );
}

function cartaoIngrediente(insumo: InsumoRow, usos: UsoNoCopo[], faixas: FaixaInsumo[], nicho?: Nicho): CartaoIngrediente | null {
  const confirmados = insumo.alertas_confirmados ?? [];
  // Receita não foi comprada: o que se confere é cada ingrediente dela.
  const doInsumo = insumo.receita ? [] : alertasPendentes(conferirInsumo(deInsumoSalvo(insumo), { faixas, nicho }), confirmados);
  const doItem = usos.flatMap((uso) =>
    alertasPendentes(alertasDoItem(insumo, uso, nicho), confirmados).map((alerta) => ({ uso, alerta }))
  );
  const alertas = [...doInsumo, ...doItem.map((x) => x.alerta)];
  if (alertas.length === 0) return null;

  // Sugestões: ×1000 que cabe no copo, e a quantidade do texto da compra.
  const escala = ["kg", "L"].includes(comoUnidade(insumo.unidade_medida)) ? 1000 : 1;
  const novas = new Map<string, number>();
  const noCopo: Record<string, number> = {};
  for (const { uso, alerta } of doItem) {
    if (alerta.sugestao === undefined) continue;
    novas.set(uso.item.id, arredondar(alerta.sugestao));
    noCopo[uso.item.id] = arredondar(alerta.sugestao * escala);
  }
  const dados: Partial<InsumoRow> = {};
  if (doInsumo.some((a) => a.codigo === "compra_contradiz")) {
    const m = lerMedidaDoTexto(insumo.como_compra);
    const conv = m && m.valores.length === 1 ? converter(m.valores[0], m.unidade, comoUnidade(insumo.unidade_medida)) : null;
    if (conv?.ok) dados.quantidade_embalagem = arredondar(conv.valor);
  }

  // Só é proposta se, aplicada, não sobra nenhuma pergunta.
  const depois = { ...insumo, ...dados };
  const resolve =
    (novas.size > 0 || dados.quantidade_embalagem !== undefined) &&
    alertasPendentes(conferirInsumo(deInsumoSalvo(depois), { faixas, nicho }), confirmados).length === 0 &&
    usos.every((u) => alertasPendentes(alertasDoItem(depois, u, nicho, novas.get(u.item.id)), confirmados).length === 0);

  return {
    insumo,
    alertas,
    usos,
    noCopo,
    proposta: resolve
      ? { dados, itens: usos.map((u) => (novas.has(u.item.id) ? { id: u.item.id, quantidade: novas.get(u.item.id) } : { id: u.item.id })) }
      : null,
    podeConfirmar: !alertas.some((a) => a.nivel === "bloqueia"),
  };
}

/** "Açaí (polpa)" -> "acai": o que identifica o ingrediente de exemplo. */
function nomeBase(nome: string): string {
  return normalizarNome(nome.replace(/\([^)]*\)/g, " "));
}

function trocasPossiveis(insumos: InsumoRow[], usos: Map<string, UsoNoCopo[]>, exemplos: Map<string, number>): CartaoTroca[] {
  const proprios = insumos.filter((i) => !i.oculto && !precoPorConferir(i, exemplos));
  return insumos.flatMap((de) => {
    if (!precoPorConferir(de, exemplos)) return [];
    const base = nomeBase(de.nome);
    const para = proprios.find((p) => {
      const n = nomeBase(p.nome);
      return p.id !== de.id && (n === base || n.startsWith(`${base} `)) && papelDoInsumo(p) === papelDoInsumo(de);
    });
    if (!base || !para) return [];
    const jaTem = new Set((usos.get(para.id) ?? []).map((u) => u.ficha.id));
    const itens = (usos.get(de.id) ?? []).flatMap((u) => {
      if (jaTem.has(u.ficha.id)) return [];
      const q = converter(Number(u.item.quantidade_utilizada), comoUnidade(de.unidade_medida), comoUnidade(para.unidade_medida));
      // Sem conversão (unidade x quilo) não dá para saber quanto vai.
      return q.ok && arredondar(q.valor) > 0 ? [{ ...u, quantidade: arredondar(q.valor) }] : [];
    });
    return itens.length > 0 ? [{ de, para, itens }] : [];
  });
}

export function usosPorInsumo(fichas: FichaRow[]): Map<string, UsoNoCopo[]> {
  const m = new Map<string, UsoNoCopo[]>();
  for (const ficha of fichas) {
    for (const item of ficha.itens) m.set(item.insumo_id, [...(m.get(item.insumo_id) ?? []), { ficha, item }]);
  }
  return m;
}

export function revisar(p: {
  insumos: InsumoRow[];
  fichas: FichaRow[];
  faixas: FaixaInsumo[];
  exemplos: Map<string, number>;
  /** Ausente = açaiteria. */
  nicho?: Nicho;
}): Revisao {
  const usos = usosPorInsumo(p.fichas);
  const porId = new Map(p.insumos.map((i) => [i.id, i]));
  const ingredientes = p.insumos.flatMap((i) => {
    const c = i.oculto ? null : cartaoIngrediente(i, usos.get(i.id) ?? [], p.faixas, p.nicho);
    return c ? [c] : [];
  });
  // Copo com quantidade errada: a soma dele também sai errada. Primeiro o item.
  const comItemErrado = new Set(
    ingredientes.flatMap((c) => c.usos.filter((u) => alertasDoItem(c.insumo, u, p.nicho).length > 0).map((u) => u.ficha.id))
  );
  const copos = p.fichas.flatMap((ficha) => {
    if (!temConteudo(ficha) || comItemErrado.has(ficha.id)) return [];
    const combo = (ficha.produtos?.length ?? 0) > 0;
    const alertas = alertasPendentes(
      conferirProduto({
        // Combo junta dois copos: a soma não se compara com um tamanho só.
        tamanhoMl: combo ? null : ficha.tamanho_ml,
        itens: todosOsItens(ficha).flatMap((it) => {
          const ins = porId.get(it.insumo_id);
          return ins
            ? [{
                nomeInsumo: ins.nome,
                categoria: categoriaSalva(ins.categoria),
                unidadeInsumo: comoUnidade(ins.unidade_medida),
                quantidade: Number(it.quantidade_utilizada),
                tipo: it.tipo,
              }]
            : [];
        }),
      }, p.nicho),
      ficha.alertas_confirmados ?? []
    );
    return alertas.length > 0 ? [{ ficha, alertas }] : [];
  });
  const trocas = trocasPossiveis(p.insumos, usos, p.exemplos);
  return { ingredientes, copos, trocas, total: ingredientes.length + copos.length + trocas.length };
}

/* ------------------------------------------------------------------ */
/* Antes e depois                                                      */
/* ------------------------------------------------------------------ */

export interface AntesDepois {
  nome: string;
  antes: string;
  depois: string;
}

export interface ImpactoCopo {
  nome: string;
  antes: number;
  depois: number;
}

/** O custo dos copos afetados, hoje e com a mudança, pelo mesmo motor do app. */
export function impactoNosCopos(p: {
  insumos: InsumoRow[];
  fichas: FichaRow[];
  loja: LojaCalc;
  /** Ingrediente como ficaria. */
  insumoNovo?: InsumoRow;
  /** Itens que mudam: quantidade na unidade gravada e, na troca, o ingrediente. */
  itensNovos: Map<string, { quantidade?: number; insumo_id?: string }>;
}): ImpactoCopo[] {
  const depois = p.insumoNovo
    ? resolverReceitas(p.insumos.map((i) =>
        i.id === p.insumoNovo!.id
          ? { ...p.insumoNovo!, custo_por_unidade: Number(p.insumoNovo!.preco_pago) / Number(p.insumoNovo!.quantidade_embalagem) }
          : i
      ))
    : p.insumos;
  const porId = new Map(p.insumos.map((i) => [i.id, i]));
  const custo = (f: FichaRow, insumos: InsumoRow[]) =>
    calcularCopo(paraFichaCalc(f, new Map(insumos.map((i) => [i.id, i]))), indexarCalc(insumos), p.loja).custoCopo;
  const mudar = (f: FichaRow): FichaRow => ({
    ...f,
    itens: f.itens.map((i) => {
      const n = p.itensNovos.get(i.id);
      return n ? { ...i, insumo_id: n.insumo_id ?? i.insumo_id, quantidade_utilizada: n.quantidade ?? i.quantidade_utilizada } : i;
    }),
    produtos: f.produtos?.map((x) => ({ ...x, ficha: x.ficha && mudar(x.ficha) })),
  });
  return p.fichas
    .filter((f) => todosOsItens(f).some((i) => p.itensNovos.has(i.id)) || (p.insumoNovo && usaInsumo(f, p.insumoNovo.id, porId)))
    .map((f) => ({
      nome: f.nome_prato,
      antes: custo(f, p.insumos),
      depois: custo(mudar(f), depois),
    }))
    // Copo que usa o ingrediente mas não muda de custo só faria volume.
    .filter((c) => Math.abs(c.depois - c.antes) >= 0.005);
}

/* ------------------------------------------------------------------ */
/* Histórico e desfazer                                                */
/* ------------------------------------------------------------------ */

interface FotoItem {
  id: string;
  quantidade: number;
}
interface Foto {
  /** Troca da conta do CMV (1 ou 2): não mexe em ingrediente. */
  regra?: number;
  insumo?: InsumoRow;
  troca?: { de: string; para: string };
  itens?: FotoItem[] | null;
}
export interface LinhaHistorico {
  id: string;
  motivo: string;
  antes: Foto;
  depois: Foto;
  criado_em: string;
}

export type Desfazer =
  | { funcao: "corrigir_insumo"; args: { p_insumo_id: string; p_dados: Record<string, unknown>; p_itens: FotoItem[] } }
  | { funcao: "trocar_insumo"; args: { p_de: string; p_para: string; p_itens: FotoItem[]; p_motivo: "desfazer" } }
  | { funcao: "trocar_regra_cmv"; args: { p_regra: number } };

function insumosDa(h: LinhaHistorico): string[] {
  if (h.antes.troca) return [h.antes.troca.de, h.antes.troca.para];
  return h.antes.insumo ? [h.antes.insumo.id] : [];
}

const igual = (a: unknown, b: unknown) => Math.abs(Number(a) - Number(b)) < 1e-9;

/**
 * O que gravar para desfazer, ou null. Só a mudança MAIS NOVA de cada
 * ingrediente, e só se nada mudou depois dela: senão "desfazer" apagaria
 * uma correção mais recente sem ninguém perceber.
 */
export function comoDesfazer(
  h: LinhaHistorico,
  todas: LinhaHistorico[],
  atual: { insumos: InsumoRow[]; fichas: FichaRow[]; regra?: number }
): Desfazer | null {
  if (h.motivo === "regra_cmv") {
    const maisNova = !todas.some((o) => o.antes.regra !== undefined && o.criado_em > h.criado_em);
    return maisNova && atual.regra === h.depois.regra && h.antes.regra
      ? { funcao: "trocar_regra_cmv", args: { p_regra: h.antes.regra } }
      : null;
  }
  if (!["edicao", "revisao", "confirmou", "troca"].includes(h.motivo)) return null;
  const meus = insumosDa(h);
  if (meus.length === 0 || todas.some((o) => o.criado_em > h.criado_em && insumosDa(o).some((i) => meus.includes(i)))) return null;

  const itens = new Map(atual.fichas.flatMap((f) => f.itens.map((i) => [i.id, i] as const)));
  const depois = h.depois.itens ?? [];
  const insumoEsperado = h.antes.troca ? h.antes.troca.para : meus[0];
  const intactos = depois.every((d) => {
    const i = itens.get(d.id);
    return i && i.insumo_id === insumoEsperado && igual(i.quantidade_utilizada, d.quantidade);
  });
  if (!intactos) return null;
  const antes = (h.antes.itens ?? []).map(({ id, quantidade }) => ({ id, quantidade }));

  if (h.antes.troca) {
    return antes.length > 0
      ? { funcao: "trocar_insumo", args: { p_de: h.antes.troca.para, p_para: h.antes.troca.de, p_itens: antes, p_motivo: "desfazer" } }
      : null;
  }
  const agora = atual.insumos.find((i) => i.id === meus[0]);
  const foi = h.depois.insumo!;
  const usosAgora = [...itens.values()].filter((i) => i.insumo_id === meus[0]).length;
  if (
    !agora ||
    usosAgora !== depois.length ||
    !igual(agora.preco_pago, foi.preco_pago) ||
    !igual(agora.quantidade_embalagem, foi.quantidade_embalagem) ||
    agora.unidade_medida !== foi.unidade_medida
  ) {
    return null;
  }
  return {
    funcao: "corrigir_insumo",
    args: { p_insumo_id: meus[0], p_dados: { ...h.antes.insumo!, motivo: "desfazer" }, p_itens: antes },
  };
}

/** "Banana: R$ 832,50 o quilo → R$ 11,10 o quilo", "Banana → Banana prata, em 3 copos". */
export function textoHistorico(h: LinhaHistorico, nomes: Map<string, string>, v = VOCABULARIOS.acaiteria): string {
  if (h.depois.regra) return h.depois.regra === 2 ? "Nova conta do CMV ligada, na loja toda" : "Voltou para a conta do CMV de antes";
  if (h.antes.troca) {
    const n = h.antes.itens?.length ?? 0;
    const t = `${nomes.get(h.antes.troca.de) ?? "Ingrediente"} → ${nomes.get(h.antes.troca.para) ?? "outro"}, em ${n} ${n === 1 ? v.copo : v.copos}`;
    return h.motivo === "desfazer" ? `Desfeito: ${t}` : t;
  }
  const a = h.antes.insumo;
  const d = h.depois.insumo;
  if (!a || !d) return "Mudança no cadastro";
  if (h.motivo === "virou_receita") return `${d.nome}: agora é receita da loja (antes, ${custoLegivel(a.preco_pago, a.quantidade_embalagem, a.unidade_medida) ?? "sem preço"})`;
  if (h.motivo === "nao_uso") return `${d.nome}: você não usa`;
  if (h.motivo === "confirmou") return `${d.nome}: você disse que está certo`;
  const antes = custoLegivel(a.preco_pago, a.quantidade_embalagem, a.unidade_medida);
  const depois = custoLegivel(d.preco_pago, d.quantidade_embalagem, d.unidade_medida);
  const prefixo = h.motivo === "desfazer" ? "Desfeito: " : "";
  if (antes === depois) {
    const foi = new Map((h.antes.itens ?? []).map((i) => [i.id, i.quantidade]));
    const n = (h.depois.itens ?? []).filter((i) => !igual(foi.get(i.id), i.quantidade)).length;
    return `${prefixo}${d.nome}: ${n > 0 ? `quantidade em ${n} ${n === 1 ? v.copo : v.copos}` : "compra conferida"}`;
  }
  return `${prefixo}${d.nome}: ${antes ?? "sem preço"} → ${depois ?? "sem preço"}`;
}
