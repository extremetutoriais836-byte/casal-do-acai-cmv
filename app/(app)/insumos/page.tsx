"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Pencil, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/components/AppContext";
import { traduzErroBanco } from "@/lib/erros";
import { brl } from "@/lib/format";
import { lerNumeroBR, numeroParaCampo, type LeituraNumero } from "@/lib/numero";
import { AvisoNumero } from "@/components/AvisoNumero";
import { custoPor100, rotuloPor100 } from "@/lib/calculo";
import { custoUnitarioBase, unidadeBaseDe, type InsumoRow } from "@/lib/cardapio";
import {
  carregarTemplates,
  ehPrecoDeExemplo,
  precosDeExemplo,
  type Template,
} from "@/lib/templates";
import { PageTitulo, Card, Rotulo, Input, Select, Botao, Vazio, CampoBusca, normalizar } from "@/components/ui";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { CardCardapioPadrao } from "@/components/CardCardapioPadrao";
import { Toast } from "@/components/Toast";

type Insumo = InsumoRow;

const UNIDADES = ["kg", "g", "L", "ml", "un"];

/**
 * Preço de vitrine. "R$ 0,0098 por grama" não diz nada a ninguém;
 * "R$ 0,98 / 100 g" dá para comparar com o do fornecedor.
 */
function custoAmigavel(i: Insumo): { valor: number; sufixo: string } {
  const base = unidadeBaseDe(i.unidade_medida);
  return {
    valor: custoPor100(custoUnitarioBase(i), base),
    sufixo: rotuloPor100(base),
  };
}

const FORM_VAZIO = {
  nome: "",
  como_compra: "",
  preco_pago: "",
  quantidade_embalagem: "",
  unidade_medida: "kg",
};

export default function InsumosPage() {
  const { restaurante, contadores, carregando: carregandoApp, recarregarContadores } = useApp();
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [form, setForm] = useState({ ...FORM_VAZIO });
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [excluir, setExcluir] = useState<Insumo | null>(null);
  const [busca, setBusca] = useState("");
  const [templates, setTemplates] = useState<Template[]>([]);
  const [aviso, setAviso] = useState<string | null>(null);
  // Em quantos copos cada ingrediente está. Ingrediente em uso não troca de
  // unidade: a quantidade dos copos é gravada na unidade dele, e trocar kg
  // por g sem converter os copos transformava 40 g de banana em 0,04 g.
  // null = ainda não se sabe (carregando ou a consulta falhou): fica travada.
  const [usos, setUsos] = useState<Map<string, number> | null>(null);
  const [usosFalhou, setUsosFalhou] = useState(false);
  const [falhaPreco, setFalhaPreco] = useState<Extract<LeituraNumero, { ok: false }> | null>(null);
  const [falhaQtd, setFalhaQtd] = useState<Extract<LeituraNumero, { ok: false }> | null>(null);

  const filtrados = useMemo(() => {
    const q = normalizar(busca);
    return q ? insumos.filter((i) => normalizar(i.nome).includes(q)) : insumos;
  }, [insumos, busca]);

  const carregar = useCallback(async () => {
    if (!restaurante) return;
    const { data } = await supabase
      .from("insumos")
      .select(
        "id, nome, como_compra, preco_pago, quantidade_embalagem, unidade_medida, custo_por_unidade"
      )
      .eq("restaurante_id", restaurante.id)
      .order("nome");
    const lista = (data as Insumo[]) ?? [];
    setInsumos(lista);

    const ids = lista.map((i) => i.id);
    if (ids.length === 0) {
      setUsos(new Map());
      setUsosFalhou(false);
      return;
    }
    const { data: itens, error: erroUsos } = await supabase
      .from("ingredientes_ficha")
      .select("insumo_id, ficha_tecnica_id")
      .in("insumo_id", ids);
    if (erroUsos) {
      // Sem resposta não dá para dizer que ninguém usa: trata como em uso.
      console.error("[insumos] erro ao ver em quais copos está:", erroUsos);
      setUsos(null);
      setUsosFalhou(true);
      return;
    }
    const copos = new Map<string, Set<string>>();
    for (const it of (itens ?? []) as { insumo_id: string; ficha_tecnica_id: string }[]) {
      const set = copos.get(it.insumo_id) ?? new Set<string>();
      set.add(it.ficha_tecnica_id);
      copos.set(it.insumo_id, set);
    }
    setUsos(new Map([...copos].map(([id, set]) => [id, set.size])));
    setUsosFalhou(false);
  }, [restaurante]);

  // O catálogo padrão serve para marcar quais preços ainda são de exemplo.
  useEffect(() => {
    void (async () => {
      setTemplates(await carregarTemplates(supabase));
    })();
  }, []);

  const exemplos = useMemo(() => precosDeExemplo(templates), [templates]);

  useEffect(() => {
    void (async () => {
      await carregar();
    })();
  }, [carregar]);

  function resetar() {
    setForm({ ...FORM_VAZIO });
    setEditandoId(null);
    setErro(null);
    setFalhaPreco(null);
    setFalhaQtd(null);
  }

  function editar(i: Insumo) {
    setEditandoId(i.id);
    setErro(null);
    setFalhaPreco(null);
    setFalhaQtd(null);
    setForm({
      nome: i.nome,
      como_compra: i.como_compra ?? "",
      preco_pago: String(i.preco_pago).replace(".", ","),
      quantidade_embalagem: String(i.quantidade_embalagem).replace(".", ","),
      unidade_medida: i.unidade_medida,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!restaurante) return;
    setErro(null);

    if (!form.nome.trim()) return setErro("Dê um nome ao ingrediente.");
    const lp = lerNumeroBR(form.preco_pago);
    const lq = lerNumeroBR(form.quantidade_embalagem);
    setFalhaPreco(lp.ok ? null : lp);
    setFalhaQtd(lq.ok ? null : lq);
    if (!lp.ok || !lq.ok) return setErro("Confira os números marcados.");
    const preco = lp.valor;
    const qtd = lq.valor;
    // Ingrediente novo com preço zero deixava o copo de graça na conta.
    if (!editandoId && preco === 0) {
      setFalhaPreco({ ok: false, motivo: "texto", mensagem: "O preço não pode ser zero. Coloque quanto você pagou." });
      return setErro("Confira os números marcados.");
    }
    if (qtd <= 0) {
      setFalhaQtd({ ok: false, motivo: "texto", mensagem: "A quantidade do pacote precisa ser maior que zero." });
      return setErro("Confira os números marcados.");
    }
    const original = editandoId ? insumos.find((i) => i.id === editandoId) : null;

    setSalvando(true);
    // Trocou a unidade: consulta de novo, porque o ingrediente pode ter
    // entrado num copo depois que esta tela abriu (outra aba, outro aparelho).
    if (original && original.unidade_medida !== form.unidade_medida) {
      const { data: itens, error: erroUsos } = await supabase
        .from("ingredientes_ficha")
        .select("ficha_tecnica_id")
        .eq("insumo_id", original.id);
      const copos = new Set((itens ?? []).map((it) => it.ficha_tecnica_id as string)).size;
      if (erroUsos || copos > 0) {
        setSalvando(false);
        setForm((f) => ({ ...f, unidade_medida: original.unidade_medida }));
        if (erroUsos) {
          setUsos(null);
          setUsosFalhou(true);
          return setErro(TEXTO_USO_DESCONHECIDO);
        }
        setUsos((m) => new Map(m ?? []).set(original.id, copos));
        return setErro(textoUnidadeTravada(original.nome, copos));
      }
    }

    const payload = {
      restaurante_id: restaurante.id,
      nome: form.nome.trim(),
      como_compra: form.como_compra.trim() || null,
      preco_pago: preco,
      quantidade_embalagem: qtd,
      unidade_medida: form.unidade_medida,
    };

    const resp = editandoId
      ? await supabase.from("insumos").update(payload).eq("id", editandoId)
      : await supabase.from("insumos").insert(payload);

    setSalvando(false);
    if (resp.error) {
      console.error("[insumos] erro ao salvar:", resp.error);
      setErro(traduzErroBanco(resp.error, "salvar o ingrediente"));
      return;
    }
    resetar();
    await carregar();
    await recarregarContadores();
  }

  async function confirmarExcluir() {
    if (!excluir) return;
    const alvo = excluir;
    setExcluir(null);
    setInsumos((prev) => prev.filter((i) => i.id !== alvo.id)); // otimista
    const { error } = await supabase.from("insumos").delete().eq("id", alvo.id);
    if (error) {
      // Provável: insumo em uso numa ficha (FK restrict).
      setErro(
        `"${alvo.nome}" está em uso em algum copo. Remova-o das fichas antes de excluir.`
      );
      await carregar();
      return;
    }
    await recarregarContadores();
  }

  const editando = Boolean(editandoId);
  const usosDoEditado = editandoId ? usos?.get(editandoId) ?? 0 : 0;
  const unidadeTravada = editando && (usos === null || usosDoEditado > 0);

  // Card de primeira vez: conta sem ingrediente OU sem copo. Quem já tem
  // as duas coisas nunca vê. Espera os contadores carregarem para o card
  // não piscar na tela de quem não precisa dele.
  const mostrarCardPadrao =
    !carregandoApp && (contadores.insumos === 0 || contadores.fichas === 0);

  return (
    <>
      <PageTitulo
        etapa="Etapa 1 de 4"
        titulo="O que você compra"
        subtitulo="Só o preço da última compra. A conta por grama a gente faz."
      />

      {mostrarCardPadrao && restaurante && (
        <div data-tour="cardapio-padrao">
        <CardCardapioPadrao
          restauranteId={restaurante.id}
          onPronto={async (msg) => {
            setAviso(msg);
            await carregar();
            await recarregarContadores();
          }}
        />
        </div>
      )}

      <Card tour="form-insumo" className={editando ? "border-profit ring-1 ring-profit/30" : ""}>
        <h2 className="mb-4 text-sm font-bold text-ink">
          {editando ? "Editando ingrediente" : "Adicionar ingrediente"}
        </h2>
        <form onSubmit={salvar} className="grid gap-4 sm:grid-cols-2">
          <label className="sm:col-span-2">
            <Rotulo>Ingrediente</Rotulo>
            <Input
              value={form.nome}
              onChange={(e) => setForm({ ...form, nome: e.target.value })}
              placeholder="Ex: Polpa de açaí"
            />
          </label>

          <label>
            <Rotulo ajuda="Quanto você pagou na última compra">Preço do pacote</Rotulo>
            <Input
              inputMode="decimal"
              value={form.preco_pago}
              onChange={(e) => {
                setForm({ ...form, preco_pago: e.target.value });
                setFalhaPreco(null);
              }}
              placeholder="Ex: 20,00"
            />
            <AvisoNumero
              falha={falhaPreco}
              onEscolher={(v) => {
                setForm({ ...form, preco_pago: numeroParaCampo(v) });
                setFalhaPreco(null);
              }}
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label>
              <Rotulo ajuda="O que vem no pacote">Quantidade</Rotulo>
              <Input
                inputMode="decimal"
                value={form.quantidade_embalagem}
                onChange={(e) => {
                  setForm({ ...form, quantidade_embalagem: e.target.value });
                  setFalhaQtd(null);
                }}
                placeholder="Ex: 1"
              />
              <AvisoNumero
                falha={falhaQtd}
                onEscolher={(v) => {
                  setForm({ ...form, quantidade_embalagem: numeroParaCampo(v) });
                  setFalhaQtd(null);
                }}
              />
            </label>
            <label>
              <Rotulo>Unidade</Rotulo>
              <Select
                value={form.unidade_medida}
                disabled={unidadeTravada}
                onChange={(e) => setForm({ ...form, unidade_medida: e.target.value })}
              >
                {UNIDADES.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </Select>
            </label>
            {unidadeTravada && (usosFalhou || usosDoEditado > 0) && (
              <p className="col-span-2 text-xs text-muted">
                {usosFalhou
                  ? TEXTO_USO_DESCONHECIDO
                  : textoUnidadeTravada(form.nome || "Este ingrediente", usosDoEditado)}
              </p>
            )}
          </div>

          <label className="sm:col-span-2">
            <Rotulo ajuda="Opcional — ajuda você a lembrar">Como você compra</Rotulo>
            <Input
              value={form.como_compra}
              onChange={(e) => setForm({ ...form, como_compra: e.target.value })}
              placeholder="Ex: pacote 1 kg"
            />
          </label>

          {erro && <p className="text-sm font-medium text-loss sm:col-span-2">{erro}</p>}

          <div className="flex items-center gap-2 sm:col-span-2">
            <Botao type="submit" disabled={salvando}>
              {salvando ? "Salvando…" : editando ? "Salvar alterações" : (
                <span className="flex items-center gap-1">
                  <Plus size={15} /> Adicionar
                </span>
              )}
            </Botao>
            {editando && (
              <Botao type="button" variante="secundario" onClick={resetar}>
                Cancelar
              </Botao>
            )}
          </div>
        </form>
        <p className="mt-3 text-xs text-muted">
          A gente calcula sozinho quanto custa cada porção — você só informa o pacote.
        </p>
      </Card>

      <div className="mt-6">
        <CampoBusca
          valor={busca}
          onChange={setBusca}
          placeholder="Buscar ingrediente…"
          total={insumos.length}
          mostrando={filtrados.length}
        />
      </div>

      <div className="space-y-2">
        {insumos.length === 0 ? (
          <Vazio>Nenhum ingrediente ainda. Adicione o primeiro acima.</Vazio>
        ) : filtrados.length === 0 ? (
          <Vazio>Nenhum ingrediente encontrado para “{busca}”.</Vazio>
        ) : (
          filtrados.map((i) => {
            const c = custoAmigavel(i);
            return (
              <div
                key={i.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-line bg-card px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="flex items-center gap-2 font-semibold text-ink">
                    <span className="truncate">{i.nome}</span>
                    {ehPrecoDeExemplo(i.nome, i.preco_pago, exemplos) && (
                      <span
                        title="Este preço veio do cardápio padrão. Troque pelo da sua última compra."
                        className="shrink-0 rounded-full bg-warn-soft px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-warn"
                      >
                        preço de exemplo
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-muted">
                    {brl(i.preco_pago)} · {i.quantidade_embalagem} {i.unidade_medida}
                    {i.como_compra ? ` · ${i.como_compra}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <p className="font-bold text-brand-deep">{brl(c.valor)}</p>
                    <p className="text-[11px] text-muted">{c.sufixo}</p>
                  </div>
                  <button
                    onClick={() => editar(i)}
                    aria-label="Editar"
                    className="rounded-lg p-2 text-muted hover:bg-line/60 hover:text-brand"
                  >
                    <Pencil size={16} />
                  </button>
                  <button
                    onClick={() => setExcluir(i)}
                    aria-label="Excluir"
                    className="rounded-lg p-2 text-muted hover:bg-loss-soft hover:text-loss"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      <Link
        href="/fichas"
        className="mt-8 flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-5 py-4 text-base font-bold text-white transition-colors hover:bg-brand-vivid"
      >
        Próximo: montar meus copos <ArrowRight size={18} />
      </Link>

      <Toast mensagem={aviso} onFechar={() => setAviso(null)} />

      <ConfirmDialog
        aberto={excluir !== null}
        titulo="Excluir ingrediente?"
        mensagem={`Tem certeza que deseja excluir "${excluir?.nome}"?`}
        onConfirmar={confirmarExcluir}
        onCancelar={() => setExcluir(null)}
      />
    </>
  );
}

const TEXTO_USO_DESCONHECIDO =
  "Não deu para ver se este ingrediente está em algum copo, então a unidade fica como está. Atualize a página para tentar de novo.";

/** "Banana está em 2 copos. Para trocar a unidade, a quantidade deles também precisa mudar." */
function textoUnidadeTravada(nome: string, copos: number): string {
  const onde = copos === 1 ? "1 copo" : `${copos} copos`;
  const deles = copos === 1 ? "dele" : "deles";
  return `${nome} está em ${onde}. Para trocar a unidade, a quantidade ${deles} também precisa mudar.`;
}
