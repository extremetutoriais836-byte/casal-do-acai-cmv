"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Pencil, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useApp, useVocab } from "@/components/AppContext";
import { traduzErroBanco } from "@/lib/erros";
import { brl } from "@/lib/format";
import { contaDaLista, textoCompraSalva } from "@/lib/compra";
import { alertasPendentes, conferirInsumo, deInsumoSalvo } from "@/lib/sanidade";
import { conferenciaDe, faltaParaConcluir, precoPorConferir } from "@/lib/conferencia";
import { LinhaOQueVende } from "@/components/OQueVende";
import { ConferirIngredientes } from "@/components/ConferirIngredientes";
import { FormIngrediente } from "@/components/FormIngrediente";
import { Receitas } from "@/components/Receitas";
import { papelDoInsumo } from "@/lib/papel";
import { custoPor100, rotuloPor100 } from "@/lib/calculo";
import { carregarInsumos, custoUnitarioBase, unidadeBaseDe, type InsumoRow } from "@/lib/cardapio";
import {
  carregarTemplates,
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
  const {
    restaurante, config, contadores, carregando: carregandoApp, recarregarContadores, fechadas, concluirIngredientes,
  } = useApp();
  const { v, t } = useVocab();
  const router = useRouter();
  const formulario = useRef<HTMLDivElement>(null);
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [editando, setEditando] = useState<Insumo | null>(null);
  // Muda a cada gravação para o formulário voltar em branco.
  const [versaoForm, setVersaoForm] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const [excluir, setExcluir] = useState<Insumo | null>(null);
  const [busca, setBusca] = useState("");
  const [templates, setTemplates] = useState<Template[] | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    if (!restaurante) return;
    try {
      setInsumos(await carregarInsumos(supabase, restaurante.id));
    } catch (error) {
      // Lista vazia por erro parece "perdi meus ingredientes": diz o que houve.
      console.error("[insumos] erro ao carregar:", error);
      setErro(traduzErroBanco(error as never, "carregar os ingredientes"));
    }
  }, [restaurante]);

  // O catálogo padrão serve para marcar quais preços ainda são de exemplo.
  useEffect(() => {
    void (async () => {
      setTemplates(await carregarTemplates(supabase));
    })();
  }, []);

  const exemplos = useMemo(() => precosDeExemplo(templates ?? []), [templates]);
  const conferencia = useMemo(() => conferenciaDe(insumos, exemplos), [insumos, exemplos]);
  const visiveis = useMemo(() => insumos.filter((i) => !i.oculto && !i.receita), [insumos]);
  const ocultos = useMemo(() => insumos.filter((i) => i.oculto), [insumos]);
  // Os que faltam conferir ficam no alto da página; aqui embaixo, o resto.
  // Na busca, todos.
  const filtrados = useMemo(() => {
    const q = normalizar(busca);
    if (q) return visiveis.filter((i) => normalizar(i.nome).includes(q));
    const faltam = new Set(conferencia.porConferir.map((x) => x.insumo.id));
    return visiveis.filter((i) => !faltam.has(i.id));
  }, [visiveis, conferencia, busca]);
  const [mostrarOcultos, setMostrarOcultos] = useState(false);
  const [receita, setReceita] = useState<"nova" | Insumo | null>(null);
  const areaReceitas = useRef<HTMLDivElement>(null);
  const [falta, setFalta] = useState<string | null>(null);
  const [concluindo, setConcluindo] = useState(false);

  useEffect(() => {
    void (async () => {
      await carregar();
    })();
  }, [carregar]);

  function editar(i: Insumo) {
    setErro(null);
    setEditando(i);
    requestAnimationFrame(() => formulario.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  async function recarregarTudo() {
    setFalta(null);
    await carregar();
    await recarregarContadores();
  }

  async function voltarAUsar(i: Insumo) {
    setErro(null);
    const { error } = await supabase.from("insumos").update({ oculto: false }).eq("id", i.id);
    if (error) return setErro(traduzErroBanco(error, "salvar"));
    await recarregarTudo();
  }

  /** "Já cadastrei tudo o que uso": abre os copos ou diz o que falta. */
  async function concluir() {
    const motivo = faltaParaConcluir(conferencia, v);
    setFalta(motivo);
    if (motivo) return;
    setConcluindo(true);
    const falha = await concluirIngredientes();
    setConcluindo(false);
    if (falha) return setFalta(falha);
    router.push("/fichas");
  }

  /** Está numa receita? Diz qual, em vez de deixar o banco recusar. */
  function pedirExclusao(i: Insumo) {
    const em = insumos.filter((r) => r.itens_receita?.some((x) => x.insumo_id === i.id));
    if (em.length === 0) return setExcluir(i);
    setErro(`${i.nome} está na receita: ${em.map((r) => r.nome).join(", ")}. Tire de lá antes de excluir.`);
    formulario.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function abrirReceita(r: "nova" | Insumo | null) {
    setReceita(r);
    if (r !== null) requestAnimationFrame(() => areaReceitas.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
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
        `"${alvo.nome}" está em uso ${t("em {algum|alguma} {copo}. Tire de lá antes de excluir.")}`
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

      {mostrarCardPadrao && contadores.fichas === 0 && <LinhaOQueVende />}
      {mostrarCardPadrao && restaurante && templates?.some((x) => x.nicho === v.nicho) && (
        <div data-tour="cardapio-padrao">
        <CardCardapioPadrao
          restauranteId={restaurante.id}
          coposDepois={fechadas}
          onPronto={async (msg) => {
            setAviso(msg);
            await recarregarTudo();
          }}
        />
        </div>
      )}

      {/* Espera o catálogo: sem ele, um preço de exemplo passaria por conferido. */}
      {templates !== null && conferencia.total > 0 && (fechadas || conferencia.porConferir.length > 0) && (
        <ConferirIngredientes conferencia={conferencia} onTrocar={editar} onMudou={recarregarTudo} />
      )}

      <div ref={formulario} className="scroll-mt-4" />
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
            await recarregarTudo();
            // Volta para a lista do que ainda falta conferir.
            if (editando && conferencia.porConferir.length > 1) window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          onCancelar={() => setEditando(null)}
        />
      )}

      {editando && papelDoInsumo(editando) === "comida" && !insumos.some((r) => r.itens_receita?.some((x) => x.insumo_id === editando.id)) && (
        <p className="mt-3 text-sm text-muted">
          Você faz {editando.nome} na loja, em vez de comprar?{" "}
          <button
            type="button"
            className="font-semibold text-brand underline"
            onClick={() => {
              const alvo = editando;
              setEditando(null);
              abrirReceita(alvo);
            }}
          >
            Transformar em receita
          </button>
        </p>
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
          total={visiveis.length}
          mostrando={filtrados.length}
        />
      </div>

      <div className="space-y-2">
        {visiveis.length === 0 ? (
          <Vazio>Nenhum ingrediente ainda. Adicione o primeiro acima.</Vazio>
        ) : filtrados.length === 0 ? (
          busca && <Vazio>Nenhum ingrediente encontrado para “{busca}”.</Vazio>
        ) : (
          filtrados.map((i) => {
            const c = custoAmigavel(i);
            const conta = contaDaLista(i);
            const exemplo = precoPorConferir(i, exemplos);
            const confira = alertasPendentes(
              conferirInsumo(deInsumoSalvo(i), { faixas: config.faixasInsumo, nicho: v.nicho }),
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
                    onClick={() => pedirExclusao(i)}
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

      {ocultos.length > 0 && (
        <div className="mt-4 text-sm">
          <button
            type="button"
            aria-expanded={mostrarOcultos}
            onClick={() => setMostrarOcultos((v) => !v)}
            className="text-xs font-medium text-muted underline hover:text-ink"
          >
            {ocultos.length === 1 ? "1 ingrediente que você não usa" : `${ocultos.length} ingredientes que você não usa`}
          </button>
          {mostrarOcultos && (
            <ul className="mt-2 divide-y divide-line rounded-xl border border-line bg-card px-4">
              {ocultos.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0 truncate text-muted">{i.nome}</span>
                  <button type="button" onClick={() => void voltarAUsar(i)} className="shrink-0 text-xs font-semibold text-brand underline">
                    Voltar a usar
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {restaurante && visiveis.length > 0 && (
        <div ref={areaReceitas} className="scroll-mt-4">
          <Receitas
            insumos={insumos}
            abertaPara={receita}
            onAbrir={abrirReceita}
            onExcluir={setExcluir}
            restauranteId={restaurante.id}
            onSalvo={async (mensagem) => {
              setReceita(null);
              setAviso(mensagem);
              await recarregarTudo();
            }}
          />
        </div>
      )}

      {fechadas ? (
        <div className="mt-8">
          {falta && (
            <p className="mb-3 rounded-lg bg-warn-soft px-4 py-3 text-sm font-medium text-ink" role="alert">
              {falta}
            </p>
          )}
          <button
            type="button"
            disabled={concluindo || templates === null}
            onClick={() => void concluir()}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-5 py-4 text-base font-bold text-white transition-colors hover:bg-brand-vivid disabled:opacity-60"
          >
            {concluindo ? t("Abrindo {seus|suas} {copos}…") : "Já cadastrei tudo o que uso"} <ArrowRight size={18} />
          </button>
        </div>
      ) : (
      <Link
        href="/fichas"
        className="mt-8 flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-5 py-4 text-base font-bold text-white transition-colors hover:bg-brand-vivid"
      >
        {t("Próximo: montar {meus|minhas} {copos}")} <ArrowRight size={18} />
      </Link>
      )}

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
