"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Pencil, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/components/AppContext";
import { traduzErroBanco } from "@/lib/erros";
import { brl } from "@/lib/format";
import { contaDaLista, textoCompraSalva } from "@/lib/compra";
import { alertasPendentes, conferirInsumo, deInsumoSalvo } from "@/lib/sanidade";
import { FormIngrediente } from "@/components/FormIngrediente";
import { custoPor100, rotuloPor100 } from "@/lib/calculo";
import { custoUnitarioBase, unidadeBaseDe, type InsumoRow } from "@/lib/cardapio";
import {
  carregarTemplates,
  ehPrecoDeExemplo,
  precosDeExemplo,
  type Template,
} from "@/lib/templates";
import { PageTitulo, Vazio, CampoBusca, normalizar } from "@/components/ui";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { CardCardapioPadrao } from "@/components/CardCardapioPadrao";
import { Toast } from "@/components/Toast";

type Insumo = InsumoRow;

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

export default function InsumosPage() {
  const { restaurante, config, contadores, carregando: carregandoApp, recarregarContadores } = useApp();
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [editando, setEditando] = useState<Insumo | null>(null);
  // Muda a cada gravação para o formulário voltar em branco.
  const [versaoForm, setVersaoForm] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const [excluir, setExcluir] = useState<Insumo | null>(null);
  const [busca, setBusca] = useState("");
  const [templates, setTemplates] = useState<Template[]>([]);
  const [aviso, setAviso] = useState<string | null>(null);

  const filtrados = useMemo(() => {
    const q = normalizar(busca);
    return q ? insumos.filter((i) => normalizar(i.nome).includes(q)) : insumos;
  }, [insumos, busca]);

  const carregar = useCallback(async () => {
    if (!restaurante) return;
    const { data, error } = await supabase
      .from("insumos")
      .select(
        "id, nome, como_compra, preco_pago, quantidade_embalagem, unidade_medida, custo_por_unidade, " +
          "categoria, compra_quantidade, compra_unidade, rendimento_origem, alertas_confirmados"
      )
      .eq("restaurante_id", restaurante.id)
      .order("nome");
    if (error) {
      // Lista vazia por erro parece "perdi meus ingredientes": diz o que houve.
      console.error("[insumos] erro ao carregar:", error);
      setErro(traduzErroBanco(error, "carregar os ingredientes"));
      return;
    }
    setInsumos((data as unknown as Insumo[]) ?? []);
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

  function editar(i: Insumo) {
    setErro(null);
    setEditando(i);
    window.scrollTo({ top: 0, behavior: "smooth" });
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
    if (editando?.id === alvo.id) setEditando(null);
    await recarregarContadores();
  }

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

      {restaurante && (
        <FormIngrediente
          key={`${editando?.id ?? "novo"}-${versaoForm}`}
          original={editando}
          restauranteId={restaurante.id}
          faixas={config.faixasInsumo}
          pesos={config.pesosMedios}
          onSalvo={async () => {
            setAviso("Ingrediente salvo.");
            setEditando(null);
            setVersaoForm((v) => v + 1);
            await carregar();
            await recarregarContadores();
          }}
          onCancelar={() => setEditando(null)}
        />
      )}

      {erro && (
        <p className="mt-4 text-sm font-medium text-loss" role="alert">
          {erro}
        </p>
      )}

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
            const conta = contaDaLista(i);
            const exemplo = ehPrecoDeExemplo(i.nome, i.preco_pago, exemplos);
            const confira = alertasPendentes(
              conferirInsumo(deInsumoSalvo(i), { faixas: config.faixasInsumo }),
              i.alertas_confirmados ?? []
            )[0]?.mensagem;
            return (
              <div
                key={i.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-line bg-card px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-ink">{i.nome}</p>
                  {(exemplo || confira || i.rendimento_origem === "estimado") && (
                    <p className="my-0.5 flex flex-wrap gap-1">
                      {exemplo && (
                        <Selo titulo="Este preço veio do cardápio padrão. Troque pelo da sua última compra.">
                          preço de exemplo
                        </Selo>
                      )}
                      {confira && <Selo titulo={confira}>confira</Selo>}
                      {i.rendimento_origem === "estimado" && (
                        <Selo titulo="Peso médio. Quando puder, pese e troque.">peso estimado</Selo>
                      )}
                    </p>
                  )}
                  <p className="text-xs text-muted">
                    {brl(i.preco_pago)} · {textoCompraSalva(i)}
                  </p>
                  {conta && <p className="text-xs text-muted">{conta}</p>}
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

function Selo({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <span
      title={titulo}
      className="rounded-full bg-warn-soft px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-warn"
    >
      {children}
    </span>
  );
}
