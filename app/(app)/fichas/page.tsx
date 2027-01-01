"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, Check, ClipboardList, Copy, Pencil, Plus, Trash2, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useApp, useVocab } from "@/components/AppContext";
import { traduzErroBanco } from "@/lib/erros";
import { brl, unidadeDigitacao } from "@/lib/format";
import { lerNumeroBR, numeroParaCampo, type LeituraNumero } from "@/lib/numero";
import { AvisoNumero } from "@/components/AvisoNumero";

type FalhaNumero = Extract<LeituraNumero, { ok: false }>;
import { calcularCopo, textoAdicionais, type LinhaItem, type ResultadoCopo } from "@/lib/calculo";
import {
  temConteudo,
  carregarCardapio,
  carregarGastoFixo,
  paraFichaCalc,
  quantidadeArmazenada,
  type DadosCardapio,
  type FichaRow,
  type InsumoRow,
} from "@/lib/cardapio";
import { faltaNoCadastro } from "@/lib/cardapioVisual";
import { paraLojaCalc } from "@/lib/restaurante";
import {
  PageTitulo,
  Card,
  Rotulo,
  Input,
  Select,
  Botao,
  Vazio,
  Chip,
  Dica,
  Interruptor,
} from "@/components/ui";
import { comMudanca, PreferenciasAdicionais, type MudancaAdicionais } from "@/components/PreferenciasAdicionais";
import { Ajuda } from "@/components/Ajuda";
import { ItensDoCombo } from "@/components/ItensDoCombo";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ContadorItens } from "@/components/ContadorItens";
import { CopiarItem, type ItemCopiado } from "@/components/CopiarItem";
import { FormIngrediente } from "@/components/FormIngrediente";
import { PrecoDeHoje } from "@/components/PrecoDeHoje";
import { perguntarLucro } from "@/lib/lucro";
import { QuadroCardapio } from "@/components/QuadroCardapio";
import { carregarPlanejados } from "@/lib/planejados";
import { combosDuplicados, fichaDuplicada, itensDuplicados } from "@/lib/duplicar";
import { calcularProgresso, copoDoPlanejado, limitarItens, type ItemPlanejado } from "@/lib/progresso";
import { carregarTemplates, precosDeExemplo } from "@/lib/templates";

/**
 * Etapa 2 — "O que vai em cada copo".
 *
 * A tela é uma aba por copo, e dentro dela duas listas que respondem a
 * duas perguntas diferentes: o que SEMPRE vai, e o que o cliente escolhe
 * de graça. A segunda é a que fazia o lojista perder dinheiro sem ver, e
 * por isso o custo dela aparece junto, com os N mais caros marcados.
 *
 * Nenhum número desta tela é calculado aqui — tudo vem de lib/calculo.
 */

const FOLGA_LIGADA = 10;

export default function FichasPage() {
  // useSearchParams (/fichas?copo=...) pede um Suspense em volta.
  return (
    <Suspense fallback={null}>
      <Fichas />
    </Suspense>
  );
}

function Fichas() {
  const copoDoLink = useSearchParams().get("copo");
  const { restaurante, principal, recarregarContadores, recarregarRestaurante, definirItensCardapio } = useApp();
  const { v, t } = useVocab();
  const declarado = restaurante?.itens_cardapio ?? null;

  const [dados, setDados] = useState<DadosCardapio | null>(null);
  const [gastoFixo, setGastoFixo] = useState(0);
  const [selecionadaId, setSelecionadaId] = useState<string | null>(copoDoLink);
  const [erro, setErro] = useState<string | null>(null);
  const [excluir, setExcluir] = useState<FichaRow | null>(null);
  const [criandoCopo, setCriandoCopo] = useState(false);
  const [salvandoPreferencia, setSalvandoPreferencia] = useState(false);
  const [salvandoFolga, setSalvandoFolga] = useState(false);
  // Só para quem disse quantos itens tem no cardápio.
  const [planejados, setPlanejados] = useState<ItemPlanejado[]>([]);
  const [exemplos, setExemplos] = useState<Map<string, number>>(new Map());
  const montagem = useRef<HTMLDivElement>(null);
  const montando = useRef(false);

  const carregar = useCallback(async () => {
    if (!restaurante) return;
    const comQuadro = restaurante.itens_cardapio !== null;
    const [d, g, p, modelos] = await Promise.all([
      carregarCardapio(supabase, restaurante.id),
      carregarGastoFixo(supabase, restaurante.id),
      comQuadro ? carregarPlanejados(supabase, restaurante.id) : [],
      comQuadro ? carregarTemplates(supabase) : [],
    ]);
    setDados(d);
    setGastoFixo(g);
    setPlanejados(p);
    setExemplos(precosDeExemplo(modelos));
  }, [restaurante]);

  useEffect(() => {
    void (async () => {
      try {
        await carregar();
      } catch (e) {
        console.error("[fichas] falha ao carregar:", e);
        setErro(traduzErroBanco(e as never, t("carregar {seus|suas} {copos}")));
      }
    })();
  }, [carregar, t]);

  // Derivado, não guardado num efeito: a aba ativa é a escolhida se ela
  // ainda existe, senão a primeira. Assim apagar um copo não deixa a tela
  // apontando para o nada.
  const selecionada = useMemo<FichaRow | null>(() => {
    if (!dados) return null;
    return dados.fichas.find((f) => f.id === selecionadaId) ?? dados.fichas[0] ?? null;
  }, [dados, selecionadaId]);

  const resultado = useMemo<ResultadoCopo | null>(() => {
    if (!dados || !selecionada || !restaurante || !principal) return null;
    return calcularCopo(
      paraFichaCalc(selecionada, dados.insumoPorId),
      dados.calcPorId,
      paraLojaCalc(restaurante, gastoFixo, principal)
    );
  }, [dados, selecionada, restaurante, gastoFixo, principal]);

  const progresso = useMemo(
    () =>
      dados && declarado !== null
        ? calcularProgresso({ declarado, fichas: dados.fichas, insumoPorId: dados.insumoPorId, planejados, exemplos, vocab: v })
        : null,
    [dados, declarado, planejados, exemplos, v]
  );

  const custos = useMemo(() => {
    if (!progresso || !dados || !restaurante || !principal) return new Map<string, number>();
    const loja = paraLojaCalc(restaurante, gastoFixo, principal);
    return new Map(
      dados.fichas.map((f) => [f.id, calcularCopo(paraFichaCalc(f, dados.insumoPorId), dados.calcPorId, loja).custoCopo])
    );
  }, [progresso, dados, restaurante, gastoFixo, principal]);

  /* ---------------------------- ações ------------------------------- */

  function abrir(id: string) {
    setCriandoCopo(false);
    setSelecionadaId(id);
    requestAnimationFrame(() => montagem.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  async function comErro(
    acao: string,
    fn: () => PromiseLike<{ error: unknown } | void>
  ) {
    setErro(null);
    try {
      const r = await fn();
      if (r && r.error) {
        console.error(`[fichas] ${acao}:`, r.error);
        setErro(traduzErroBanco(r.error as never, acao));
        // Uma ação de dois passos pode ter gravado o primeiro: mostra o que ficou.
        await carregar();
        return false;
      }
      await carregar();
      // O menu também mostra "4 de 10 montados".
      if (declarado !== null) void recarregarContadores();
      return true;
    } catch (e) {
      console.error(`[fichas] ${acao}:`, e);
      setErro(traduzErroBanco(e as never, acao));
      return false;
    }
  }

  async function mudarMaxAdicionais(ficha: FichaRow, novo: number) {
    const n = Math.max(0, Math.min(10, Math.trunc(novo)));
    // Otimista: o número muda na hora e o custo recalcula junto.
    setDados((prev) =>
      prev
        ? {
            ...prev,
            fichas: prev.fichas.map((f) =>
              f.id === ficha.id ? { ...f, adicionais_gratis_max: n } : f
            ),
          }
        : prev
    );
    await comErro("salvar o limite de adicionais", () =>
      supabase
        .from("fichas_tecnicas")
        .update({ adicionais_gratis_max: n })
        .eq("id", ficha.id)
    );
  }

  async function mudarPreferencia(ficha: FichaRow, m: MudancaAdicionais) {
    setSalvandoPreferencia(true);
    setDados((d) => d && comMudanca(d, ficha.id, m));
    await comErro("salvar o que o cliente costuma pegar", () =>
      m.item
        ? supabase.from("ingredientes_ficha").update({ quase_sempre: m.item.quase_sempre }).eq("id", m.item.id)
        : supabase.from("fichas_tecnicas").update(m.ficha ?? {}).eq("id", ficha.id)
    );
    setSalvandoPreferencia(false);
  }

  async function mudarFolga(ligada: boolean) {
    if (!restaurante) return;
    setSalvandoFolga(true);
    const { error } = await supabase
      .from("restaurantes")
      .update({ folga_pct: ligada ? FOLGA_LIGADA : 0 })
      .eq("id", restaurante.id);
    setSalvandoFolga(false);
    if (error) {
      console.error("[fichas] folga:", error);
      setErro(traduzErroBanco(error, "salvar a folga"));
      return;
    }
    await recarregarRestaurante();
  }

  async function adicionarItem(
    ficha: FichaRow,
    insumoId: string,
    digitado: number,
    tipo: "base" | "adicional_gratis"
  ) {
    const ins = dados?.insumoPorId.get(insumoId);
    if (!ins) return false;
    return comErro("adicionar o ingrediente", () =>
      supabase
        .from("ingredientes_ficha")
        .insert({
          ficha_tecnica_id: ficha.id,
          insumo_id: insumoId,
          quantidade_utilizada: quantidadeArmazenada(digitado, ins.unidade_medida),
          tipo,
        })
    );
  }

  async function mudarQuantidade(itemId: string, insumo: InsumoRow, digitado: number) {
    return comErro("salvar a quantidade", () =>
      supabase
        .from("ingredientes_ficha")
        .update({
          quantidade_utilizada: quantidadeArmazenada(digitado, insumo.unidade_medida),
        })
        .eq("id", itemId)
    );
  }

  async function removerItem(itemId: string) {
    return comErro("remover o ingrediente", () =>
      supabase.from("ingredientes_ficha").delete().eq("id", itemId).then((r) => r)
    );
  }

  async function criarCopo(
    nome: string,
    tamanhoMl: number | null,
    preco: number | null,
    planejado?: ItemPlanejado,
    meioAMeio = false
  ) {
    let novoId: string | null = null;
    const ok = await comErro(t("criar {o|a} {copo}"), async () => {
      const r = await supabase
        .from("fichas_tecnicas")
        .insert({
          restaurante_id: restaurante!.id,
          nome_prato: nome,
          preco_venda: preco ?? 0,
          tamanho_ml: tamanhoMl,
          adicionais_gratis_max: 0,
          ...(meioAMeio ? { regra_combo: "mais_caro" } : {}),
          ordem: (dados?.fichas.length ?? 0) + 1,
        })
        .select("id")
        .single();
      if (r.error) return r;
      novoId = (r.data as { id: string }).id;
      if (!planejado) return;
      // Liga o copo ao item da lista de espera, para ele não aparecer duas vezes.
      return supabase.from("itens_planejados").update({ ficha_id: novoId }).eq("id", planejado.id);
    });
    if (novoId) {
      setCriandoCopo(false);
      abrir(novoId);
    }
    if (ok) await recarregarContadores();
    return ok;
  }

  async function montarPlanejado(p: ItemPlanejado) {
    if (montando.current) return; // toque duplo não cria dois copos
    montando.current = true;
    const { nome, tamanhoMl } = copoDoPlanejado(p.nome, v);
    await criarCopo(nome, tamanhoMl, null, p, v.nicho === "pizzaria" && /meio a meio|meia a meia/i.test(nome));
    montando.current = false;
  }

  async function descartarPlanejado(p: ItemPlanejado) {
    await comErro("tirar o item da lista", () =>
      supabase.from("itens_planejados").update({ descartado: true }).eq("id", p.id).then((r) => r)
    );
  }

  /** Ingredientes de outro copo, com as quantidades que o lojista acabou de digitar. */
  async function copiarItens(ficha: FichaRow, itens: ItemCopiado[], maxAdicionais: number) {
    return comErro("copiar os ingredientes", async () => {
      const r = await supabase
        .from("ingredientes_ficha")
        .insert(itens.map((i) => ({ ...i, ficha_tecnica_id: ficha.id })));
      if (r.error || maxAdicionais === ficha.adicionais_gratis_max) return r;
      return supabase.from("fichas_tecnicas").update({ adicionais_gratis_max: maxAdicionais }).eq("id", ficha.id);
    });
  }

  /** Mesmos ingredientes, adicionais e lucro, com outro nome. O preço de hoje não vai junto: é outro item. */
  async function duplicarCopo(f: FichaRow, nome: string): Promise<string | null> {
    const limpo = nome.trim().replace(/\s+/g, " ");
    const problema = nomeInvalido(limpo);
    if (problema) return problema;
    let novoId: string | null = null;
    const ok = await comErro(t("duplicar {o|a} {copo}"), async () => {
      const r = await supabase
        .from("fichas_tecnicas")
        .insert(fichaDuplicada(f, restaurante!.id, limpo, (dados?.fichas.length ?? 0) + 1))
        .select("id")
        .single();
      if (r.error) return r;
      const id = (r.data as { id: string }).id;
      const itens = itensDuplicados(f, id);
      const combos = combosDuplicados(f, id);
      let i = itens.length > 0 ? await supabase.from("ingredientes_ficha").insert(itens) : { error: null };
      if (!i.error && combos.length > 0) i = await supabase.from("itens_combo").insert(combos);
      // Sem os ingredientes, a cópia seria um item vazio que ninguém pediu.
      if (i.error) await supabase.from("fichas_tecnicas").delete().eq("id", id);
      else novoId = id;
      return i;
    });
    if (!ok || !novoId) return "Não foi possível duplicar agora. Tente de novo.";
    abrir(novoId);
    await recarregarContadores();
    return null;
  }

  function nomeInvalido(limpo: string, menos?: string): string | null {
    if (!limpo) return t("Digite um nome para {o|a} {copo}.");
    if (limpo.length > 60) return "Nome muito longo (até 60 letras).";
    const repetido = dados?.fichas.some((f) => f.id !== menos && f.nome_prato.trim().toLowerCase() === limpo.toLowerCase());
    return repetido ? t("Já existe {um|uma} {copo} com esse nome.") : null;
  }

  /** Troca só o nome: ingredientes, preço e o vínculo com o cardápio padrão ficam. */
  async function renomearCopo(id: string, nome: string): Promise<string | null> {
    const limpo = nome.trim().replace(/\s+/g, " ");
    const problema = nomeInvalido(limpo, id);
    if (problema) return problema;
    const ok = await comErro(t("renomear {o|a} {copo}"), () =>
      supabase.from("fichas_tecnicas").update({ nome_prato: limpo }).eq("id", id).then((r) => r)
    );
    return ok ? null : "Não foi possível renomear agora. Tente de novo.";
  }

  async function confirmarExcluir() {
    if (!excluir) return;
    const alvo = excluir;
    setExcluir(null);
    const ok = await comErro(t("excluir {o|a} {copo}"), async () => {
      // O item em destaque em "Seus preços" não sai do banco enquanto for o destaque.
      const r = await supabase.from("restaurantes").update({ copo_principal: null }).eq("id", restaurante!.id).eq("copo_principal", alvo.id);
      // Os ingredientes saem junto, no mesmo passo: se o banco recusar, nada se perde.
      return r.error ? r : supabase.from("fichas_tecnicas").delete().eq("id", alvo.id);
    });
    if (!ok) return;
    if (restaurante?.copo_principal === alvo.id) await recarregarRestaurante();
    await recarregarContadores();
  }

  /** Está num combo? Diz qual, em vez de deixar o banco recusar. */
  function pedirExclusao(alvo: FichaRow) {
    const combos = dados?.fichas.filter((f) => f.produtos?.some((p) => p.produto_id === alvo.id)) ?? [];
    if (combos.length === 0) return setExcluir(alvo);
    setErro(`${alvo.nome_prato} está em: ${combos.map((f) => f.nome_prato).join(", ")}. Tire de lá antes de excluir.`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function juntarItem(ficha: FichaRow, produtoId: string, quantidade: number) {
    return comErro("juntar o item", () =>
      supabase.from("itens_combo").insert({ ficha_tecnica_id: ficha.id, produto_id: produtoId, quantidade })
    );
  }

  async function mudarQuantidadeDoCombo(linhaId: string, quantidade: number) {
    return comErro("salvar a quantidade", () => supabase.from("itens_combo").update({ quantidade }).eq("id", linhaId));
  }

  async function tirarDoCombo(linhaId: string) {
    return comErro("tirar o item", () => supabase.from("itens_combo").delete().eq("id", linhaId));
  }

  /* ---------------------------- render ------------------------------ */

  if (!dados) {
    return (
      <>
        <PageTitulo
          etapa="Etapa 2 de 4"
          titulo={t("O que vai em cada {copo}")}
          subtitulo={t("Monte {o|a} {copo} como você serve. O custo aparece sozinho.")}
        />
        <Vazio>{t("Carregando {seus|suas} {copos}…")}</Vazio>
      </>
    );
  }

  const visiveis = dados.insumos.filter((i) => !i.oculto);
  const semInsumos = visiveis.length === 0;
  const aoCriarInsumo = async () => {
    await carregar();
    await recarregarContadores();
  };
  // Combo não serve de modelo: copiar só os ingredientes dele deixaria faltando os outros itens.
  const outrosComItens = dados.fichas.filter((f) => f.id !== selecionada?.id && f.itens.length > 0 && !f.produtos?.length);
  // Combo não entra em combo: nem o que já é um, nem o que já está em outro.
  const jaEmCombo = dados.fichas.some((f) => f.produtos?.some((p) => p.produto_id === selecionada?.id));
  const paraJuntar =
    !selecionada || jaEmCombo
      ? []
      : dados.fichas.filter(
          (f) => f.id !== selecionada.id && f.itens.length > 0 && !f.produtos?.length && !selecionada.produtos?.some((p) => p.produto_id === f.id)
        );

  return (
    <>
      <PageTitulo
        etapa="Etapa 2 de 4"
        titulo={t("O que vai em cada {copo}")}
        subtitulo={t("Monte {o|a} {copo} como você serve. O custo aparece sozinho.")}
      />

      {erro && (
        <p className="mb-4 rounded-lg border border-loss/30 bg-loss-soft px-4 py-3 text-sm font-medium text-loss">
          {erro}
        </p>
      )}

      {progresso && (
        <QuadroCardapio
          progresso={progresso}
          custos={custos}
          selecionadaId={selecionada?.id ?? null}
          bloqueado={semInsumos}
          onAbrir={abrir}
          onMontar={(p) => void montarPlanejado(p)}
          onNovo={() => {
            setCriandoCopo(true);
            requestAnimationFrame(() => montagem.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
          }}
          onDescartar={(p) => void descartarPlanejado(p)}
          onNumero={definirItensCardapio}
        />
      )}

      <div ref={montagem} className="scroll-mt-4" />

      {semInsumos ? (
        <Vazio>
          Primeiro cadastre o que você compra.{" "}
          <Link href="/insumos" className="font-semibold text-brand underline">
            Ir para os ingredientes
          </Link>
          .
        </Vazio>
      ) : (
        <>
          {/* ---------- Abas de copo (sem o quadro do cardápio) ---------- */}
          {!progresso && (
          <div className="-mx-1 mb-5 flex gap-2 overflow-x-auto px-1 pb-1">
            {dados.fichas.map((f) => (
              <Chip
                key={f.id}
                ativo={selecionada?.id === f.id}
                onClick={() => setSelecionadaId(f.id)}
              >
                {f.nome_prato}
              </Chip>
            ))}
            <Chip onClick={() => setCriandoCopo(true)} aria-label={t("Criar {um|uma} {copo} {novo|nova}")}>
              <span className="flex items-center gap-1">
                <Plus size={14} /> {t("{Novo|Nova} {copo}")}
              </span>
            </Chip>
          </div>
          )}
          {!progresso && restaurante?.itens_cardapio_adiado_em && (
            <DizerQuantosItens minimo={dados.fichas.length} onSalvar={definirItensCardapio} />
          )}

          {criandoCopo && (
            <FormNovoCopo onCriar={(nome, ml, preco, meio) => criarCopo(nome, ml, preco, undefined, meio)} onCancelar={() => setCriandoCopo(false)} />
          )}

          {!selecionada ? (
            !progresso && (
              <Vazio>
                {t("Você ainda não tem {copo} {nenhum|nenhuma}. Crie {o primeiro|a primeira} em “{Novo|Nova} {copo}”.")}
              </Vazio>
            )
          ) : (
            resultado && (
              <div className="space-y-4">
                <NomeDoCopo
                  key={selecionada.id}
                  nome={selecionada.nome_prato}
                  onSalvar={(nome) => renomearCopo(selecionada.id, nome)}
                  onDuplicar={(nome) => duplicarCopo(selecionada, nome)}
                />

                {!temConteudo(selecionada) && selecionada.regra_combo !== "mais_caro" && outrosComItens.length > 0 && (
                  <CopiarItem
                    key={`copiar-${selecionada.id}`}
                    outros={outrosComItens}
                    insumoPorId={dados.insumoPorId}
                    onCopiar={(itens, max) => copiarItens(selecionada, itens, max)}
                  />
                )}

                {/* ---------- O QUE SEMPRE VAI ---------- */}
                <Card tour="copo-sempre-vai">
                  <h2 className="mb-1 flex items-center text-xs font-bold uppercase tracking-wide text-brand">
                    O que sempre vai
                    <Ajuda sobre="gramas" />
                  </h2>
                  <div className="mb-4 text-xs text-muted">
                    {v.sempreVai}{" "}
                    <Ajuda sobre="embalagem" texto="O que entra de embalagem?" />
                  </div>

                  <ListaItens
                    linhas={resultado.itensBase.filter((l) => !l.combo)}
                    insumoPorId={dados.insumoPorId}
                    itens={selecionada.itens}
                    onQuantidade={mudarQuantidade}
                    onRemover={removerItem}
                    vazio={selecionada.produtos?.length || selecionada.regra_combo === "mais_caro" ? "" : t("Nada aqui ainda. Comece {comece}.")}
                  />

                  <SeletorInsumo
                    key={`base-${selecionada.id}`}
                    insumos={visiveis}
                    onCriado={aoCriarInsumo}
                    jaUsados={selecionada.itens
                      .filter((i) => i.tipo === "base")
                      .map((i) => i.insumo_id)}
                    rotulo="Adicionar ingrediente"
                    onAdicionar={(id, q) => adicionarItem(selecionada, id, q, "base")}
                  />
                  <ItensDoCombo
                    key={`combo-${selecionada.id}`}
                    linhas={resultado.juntos}
                    opcoes={paraJuntar}
                    maisCaro={selecionada.regra_combo === "mais_caro"}
                    onRegra={
                      v.nicho === "pizzaria" || selecionada.regra_combo === "mais_caro"
                        ? (m) =>
                            comErro("salvar", () =>
                              supabase.from("fichas_tecnicas").update({ regra_combo: m ? "mais_caro" : "soma" }).eq("id", selecionada.id)
                            )
                        : undefined
                    }
                    onJuntar={(id, q) => juntarItem(selecionada, id, q)}
                    onQuantidade={mudarQuantidadeDoCombo}
                    onRemover={tirarDoCombo}
                  />
                </Card>

                {/* ---------- ADICIONAIS GRÁTIS ---------- */}
                <Card>
                  <h2 className="mb-1 flex items-center text-xs font-bold uppercase tracking-wide text-brand">
                    Adicionais grátis
                    <Dica>
                      {resultado.regraCmv === 2
                        ? "O cliente escolhe os que quiser dentro do limite. A gente conta inteiro o que quase todo mundo pega e a média dos outros, e mostra quanto sobra se ele pegar os mais caros."
                        : "O cliente escolhe os que quiser dentro do limite, e vai escolher os melhores. A gente conta os mais caros para o seu preço aguentar qualquer combinação."}
                    </Dica>
                  </h2>

                  <div className="mb-4 flex items-center gap-3">
                    <label className="flex items-center gap-2 text-sm text-ink">
                      <span>O cliente escolhe até</span>
                      <Input
                        type="number"
                        min={0}
                        max={10}
                        inputMode="numeric"
                        className="w-16 text-center"
                        value={String(selecionada.adicionais_gratis_max ?? 0)}
                        onChange={(e) =>
                          void mudarMaxAdicionais(
                            selecionada,
                            Number(e.target.value) || 0
                          )
                        }
                      />
                      <span>
                        {(selecionada.adicionais_gratis_max ?? 0) === 1 ? "item" : "itens"}
                      </span>
                    </label>
                  </div>

                  {resultado.regraCmv === 2 && resultado.adicionaisContados > 0 && (
                    <p className="mb-3 rounded-lg bg-surface px-3 py-2 text-xs text-ink ring-1 ring-line">
                      A gente conta <strong>{textoAdicionais(resultado)}</strong>.
                    </p>
                  )}
                  {resultado.regraCmv === 1 &&
                    (selecionada.adicionais_gratis_max ?? 0) > 0 &&
                    resultado.adicionais.length > 0 && (
                      <p className="mb-3 rounded-lg bg-warn-soft px-3 py-2 text-xs text-ink">
                        A gente conta{" "}
                        <strong>
                          {resultado.adicionaisContados === 1
                            ? "o mais caro"
                            : `os ${resultado.adicionaisContados} mais caros`}
                        </strong>
                        , pra você nunca sair no prejuízo quando o cliente escolhe.
                      </p>
                    )}

                  {resultado.adicionais.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-sm text-muted">
                      {t("Est{e|a} {copo} não tem adicionais grátis.")}
                    </p>
                  ) : (
                    <ListaItens
                      linhas={resultado.adicionais}
                      insumoPorId={dados.insumoPorId}
                      itens={selecionada.itens}
                      onQuantidade={mudarQuantidade}
                      onRemover={removerItem}
                      mostrarContado
                      pelaMedia={resultado.regraCmv === 2}
                      vazio=""
                    />
                  )}

                  {resultado.regraCmv === 2 && (
                    <div className="mb-4 mt-2">
                      <PreferenciasAdicionais
                        ficha={selecionada}
                        insumoPorId={dados.insumoPorId}
                        ocupado={salvandoPreferencia}
                        onMudar={(m) => void mudarPreferencia(selecionada, m)}
                      />
                    </div>
                  )}

                  <SeletorInsumo
                    key={`adic-${selecionada.id}`}
                    insumos={visiveis}
                    onCriado={aoCriarInsumo}
                    jaUsados={selecionada.itens
                      .filter((i) => i.tipo === "adicional_gratis")
                      .map((i) => i.insumo_id)}
                    rotulo="Adicionar adicional grátis"
                    onAdicionar={(id, q) =>
                      adicionarItem(selecionada, id, q, "adicional_gratis")
                    }
                  />
                </Card>

                {/* ---------- Folga ---------- */}
                <Card>
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="flex items-center text-sm font-semibold text-ink">
                        Folga de {FOLGA_LIGADA} % para a mão pesada
                        <Dica>
                          Na prática nunca sai a gramatura exata. Esta folga cobre o que
                          passa na hora de servir. Casca e perda de preparo você já diz no
                          ingrediente, em quanto rendeu.
                        </Dica>
                      </p>
                      <p className="mt-0.5 text-xs text-muted">
                        {t("Aquele pouquinho a mais que vai em cada {copo}.")}
                      </p>
                    </div>
                    <Interruptor
                      ligado={(restaurante?.folga_pct ?? 0) > 0}
                      onChange={(v) => void mudarFolga(v)}
                      ocupado={salvandoFolga}
                      rotulo={`Folga de ${FOLGA_LIGADA}% para a mão pesada`}
                    />
                  </div>
                  {resultado.folga > 0 && (
                    <p className="mt-3 text-xs text-muted">
                      Hoje a folga acrescenta <strong>{brl(resultado.folga)}</strong> a{" "}
                      {t("est{e|a} {copo}. Vale para {todos os|todas as} {copos}.")}
                    </p>
                  )}
                </Card>

                {/* ---------- Quanto cobra hoje ---------- */}
                {temConteudo(selecionada) && (
                  <PrecoDeHoje
                    key={`preco-${selecionada.id}-${selecionada.preco_venda}`}
                    r={resultado}
                    canal={principal?.id ?? "ifood"}
                    semSugestao={perguntarLucro(resultado, selecionada.alertas_confirmados)}
                    incompleto={faltaNoCadastro(selecionada, dados.insumoPorId) !== null}
                    onSalvar={(v) =>
                      comErro("salvar o preço", () =>
                        supabase.from("fichas_tecnicas").update({ preco_venda: v }).eq("id", selecionada.id)
                      )
                    }
                  />
                )}

                {/* ---------- Rodapé: custo do copo ---------- */}
                <div className="sticky bottom-3 rounded-2xl border border-brand/20 bg-brand-deep p-5 text-white shadow-lg">
                  <div className="flex items-end justify-between gap-4">
                    <div>
                      <p className="text-xs uppercase tracking-wide text-white/70">
                        {t("Custo d{o|a}")} {selecionada.nome_prato.toLowerCase()}
                      </p>
                      <p className="text-3xl font-extrabold">{brl(resultado.custoCopo)}</p>
                    </div>
                    <Link
                      href={`/dashboard?copo=${selecionada.id}#cardapio`}
                      className="flex items-center gap-1 rounded-lg bg-white/15 px-3 py-2 text-xs font-semibold text-white hover:bg-white/25"
                    >
                      <ClipboardList size={14} /> Ver a conta
                    </Link>
                  </div>
                  {resultado.incompleto && (
                    <p className="mt-2 rounded-lg bg-white/15 px-3 py-2 text-xs font-semibold text-white">
                      {t("Conta incompleta: um item dest{e|a} {copo} saiu da sua lista de ingredientes.")}{" "}
                      Tire ou troque esse item para o custo ficar certo.
                    </p>
                  )}
                  <p className="mt-2 text-xs text-white/70">
                    Ingredientes {brl(resultado.custoIngredientes)}
                    {resultado.folga > 0 && <> + folga {brl(resultado.folga)}</>}. Ainda
                    sem a taxa do app e sem os gastos fixos.
                  </p>
                </div>

                <div className="pt-1 text-right">
                  <button
                    onClick={() => pedirExclusao(selecionada)}
                    className="text-xs font-medium text-muted underline hover:text-loss"
                  >
                    {t("Excluir {o|a}")} {selecionada.nome_prato.toLowerCase()}
                  </button>
                </div>
              </div>
            )
          )}

          <Link
            href="/custos-fixos"
            className="mt-8 flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-5 py-4 text-base font-bold text-white transition-colors hover:bg-brand-vivid"
          >
            Próximo: minha loja <ArrowRight size={18} />
          </Link>
        </>
      )}

      <ConfirmDialog
        aberto={excluir !== null}
        titulo={t("Excluir est{e|a} {copo}?")}
        mensagem={`"${excluir?.nome_prato}" e seus ingredientes serão apagados. Os ingredientes do seu estoque continuam.`}
        onConfirmar={confirmarExcluir}
        onCancelar={() => setExcluir(null)}
      />
    </>
  );
}

/* ================================================================== *
 *  Quem tocou em "Agora não" ainda pode dizer o número depois
 * ================================================================== */

function DizerQuantosItens({
  minimo,
  onSalvar,
}: {
  minimo: number;
  onSalvar: (n: number) => Promise<string | null>;
}) {
  const [numero, setNumero] = useState<number | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  if (numero === null) {
    return (
      <button
        type="button"
        onClick={() => setNumero(limitarItens(minimo))}
        className="mb-4 text-xs font-medium text-muted underline hover:text-ink"
      >
        Dizer quantos itens tenho no cardápio
      </button>
    );
  }
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <ContadorItens valor={numero} minimo={minimo} onChange={setNumero} />
      <Botao onClick={async () => setErro(await onSalvar(numero))}>Salvar</Botao>
      <button type="button" className="text-sm text-muted underline" onClick={() => setNumero(null)}>
        Cancelar
      </button>
      {erro && <p className="w-full text-sm font-medium text-loss">{erro}</p>}
    </div>
  );
}

/* ================================================================== *
 *  Lista de ingredientes de um bloco
 * ================================================================== */

function ListaItens({
  linhas,
  insumoPorId,
  itens,
  onQuantidade,
  onRemover,
  mostrarContado = false,
  pelaMedia = false,
  vazio,
}: {
  linhas: LinhaItem[];
  insumoPorId: Map<string, InsumoRow>;
  itens: FichaRow["itens"];
  onQuantidade: (itemId: string, insumo: InsumoRow, digitado: number) => Promise<boolean>;
  onRemover: (itemId: string) => Promise<boolean>;
  mostrarContado?: boolean;
  /** Regra 2: o que não está marcado também entra, pela média. */
  pelaMedia?: boolean;
  vazio: string;
}) {
  if (linhas.length === 0) {
    return vazio ? (
      <p className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-sm text-muted">
        {vazio}
      </p>
    ) : null;
  }

  // O motor devolve a linha por insumo_id; a tela precisa do id da LINHA
  // para poder editar e remover.
  const itemIdPorInsumo = new Map(itens.map((i) => [i.insumo_id, i.id]));

  return (
    <ul className="divide-y divide-line">
      {linhas.map((l) => {
        const insumo = insumoPorId.get(l.insumoId);
        const itemId = itemIdPorInsumo.get(l.insumoId);
        if (!insumo || !itemId) {
          return (
            <li key={l.insumoId} className="py-3 text-sm text-loss">
              Ingrediente removido do estoque — exclua esta linha.
            </li>
          );
        }
        return (
          <LinhaEditavel
            key={itemId}
            itemId={itemId}
            insumo={insumo}
            linha={l}
            mostrarContado={mostrarContado}
            pelaMedia={pelaMedia}
            onQuantidade={onQuantidade}
            onRemover={onRemover}
          />
        );
      })}
    </ul>
  );
}

/**
 * Uma linha de ingrediente. O `key` é o id da linha, então trocar de copo
 * remonta o componente e o campo volta ao valor do banco — é por isso que
 * dá para usar useState com valor inicial aqui sem efeito nenhum.
 */
function LinhaEditavel({
  itemId,
  insumo,
  linha,
  mostrarContado,
  pelaMedia,
  onQuantidade,
  onRemover,
}: {
  itemId: string;
  insumo: InsumoRow;
  linha: LinhaItem;
  mostrarContado: boolean;
  pelaMedia: boolean;
  onQuantidade: (itemId: string, insumo: InsumoRow, digitado: number) => Promise<boolean>;
  onRemover: (itemId: string) => Promise<boolean>;
}) {
  const [valor, setValor] = useState(() =>
    String(Number(linha.quantidade.toFixed(3))).replace(".", ",")
  );
  const [salvando, setSalvando] = useState(false);
  const [falha, setFalha] = useState<FalhaNumero | null>(null);

  async function gravar(q: number) {
    if (q <= 0) {
      setFalha({ ok: false, motivo: "texto", mensagem: "A quantidade precisa ser maior que zero." });
      return;
    }
    setFalha(null);
    if (Math.abs(q - linha.quantidade) < 1e-9) return;
    setSalvando(true);
    await onQuantidade(itemId, insumo, q);
    setSalvando(false);
  }

  async function salvar() {
    const r = lerNumeroBR(valor);
    if (!r.ok) {
      setFalha(r);
      return;
    }
    await gravar(r.valor);
  }

  const apagado = mostrarContado && !linha.contado && !pelaMedia;

  return (
    <li className={`py-3 ${apagado ? "opacity-50" : ""}`}>
      {/* Linha 1: o que é e quanto custa. Linha 2: quanto vai. Em duas
          linhas porque no celular não cabe nome, campo, preço e lixeira
          lado a lado sem o nome sumir. */}
      <div className="flex items-baseline justify-between gap-3">
        <p className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium text-ink">
          <span className="truncate">{linha.nome}</span>
          {mostrarContado && linha.contado && (
            <span className="shrink-0 rounded-full bg-warn-soft px-2 py-0.5 text-[10px] font-bold uppercase text-warn">
              {pelaMedia ? "quase sempre" : "na conta"}
            </span>
          )}
        </p>
        <p className="shrink-0 text-sm font-bold text-brand-deep">{brl(linha.custo)}</p>
      </div>

      <div className="mt-2 flex items-center gap-2">
        <Input
          inputMode="decimal"
          className="w-24 text-right"
          value={valor}
          disabled={salvando}
          onChange={(e) => {
            setValor(e.target.value);
            setFalha(null);
          }}
          onBlur={() => void salvar()}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          }}
          aria-label={`Quantidade de ${linha.nome}`}
          aria-invalid={falha ? true : undefined}
        />
        <span className="text-xs text-muted">{unidadeDigitacao(insumo.unidade_medida)}</span>
        <span className="min-w-0 flex-1 truncate text-xs text-muted">
          {linha.pctDoCusto >= 1 ? `· ${linha.pctDoCusto.toFixed(0)} % do custo` : "· pouco peso"}
        </span>
        <button
          onClick={() => void onRemover(itemId)}
          aria-label={`Remover ${linha.nome}`}
          className="shrink-0 rounded-lg p-2 text-muted hover:bg-loss-soft hover:text-loss"
        >
          <Trash2 size={15} />
        </button>
      </div>
      <AvisoNumero
        falha={falha}
        onEscolher={(v) => {
          setValor(numeroParaCampo(v));
          void gravar(v);
        }}
      />
    </li>
  );
}

/* ================================================================== *
 *  Adicionar um ingrediente ao copo
 * ================================================================== */

function SeletorInsumo({
  insumos,
  jaUsados,
  rotulo,
  onAdicionar,
  onCriado,
}: {
  insumos: InsumoRow[];
  jaUsados: string[];
  rotulo: string;
  onAdicionar: (insumoId: string, digitado: number) => Promise<boolean>;
  /** Cadastrou um ingrediente novo daqui: recarrega a lista. */
  onCriado: () => Promise<void>;
}) {
  const { restaurante, config } = useApp();
  const [criando, setCriando] = useState(false);
  const [aberto, setAberto] = useState(false);
  const [insumoId, setInsumoId] = useState("");
  const [quantidade, setQuantidade] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [falha, setFalha] = useState<FalhaNumero | null>(null);

  const usados = new Set(jaUsados);
  const disponiveis = insumos.filter((i) => !usados.has(i.id));
  const escolhido = insumos.find((i) => i.id === insumoId);

  if (!aberto) {
    return (
      <button
        onClick={() => setAberto(true)}
        className="mt-3 flex items-center gap-1 text-sm font-semibold text-brand hover:text-brand-vivid"
      >
        <Plus size={15} />
        {rotulo}
      </button>
    );
  }

  async function adicionar(escolhido?: number) {
    if (!insumoId) return;
    let q = escolhido;
    if (q === undefined) {
      const r = lerNumeroBR(quantidade);
      if (!r.ok) {
        setFalha(r);
        return;
      }
      q = r.valor;
    }
    if (q <= 0) {
      setFalha({ ok: false, motivo: "texto", mensagem: "A quantidade precisa ser maior que zero." });
      return;
    }
    setFalha(null);
    setSalvando(true);
    const ok = await onAdicionar(insumoId, q);
    setSalvando(false);
    if (ok) {
      setInsumoId("");
      setQuantidade("");
      setAberto(false);
    }
  }

  return (
    <div className="mt-3 rounded-xl border border-brand/30 bg-surface p-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
        <label>
          <Rotulo>Ingrediente</Rotulo>
          <Select value={insumoId} onChange={(e) => setInsumoId(e.target.value)}>
            <option value="">Escolha…</option>
            {disponiveis.map((i) => (
              <option key={i.id} value={i.id}>
                {i.nome}
              </option>
            ))}
          </Select>
        </label>
        <label>
          <Rotulo>
            Quanto vai{escolhido ? ` (${unidadeDigitacao(escolhido.unidade_medida)})` : ""}
          </Rotulo>
          <Input
            inputMode="decimal"
            className="w-28"
            value={quantidade}
            onChange={(e) => {
              setQuantidade(e.target.value);
              setFalha(null);
            }}
            placeholder="Ex: 160"
          />
          <AvisoNumero
            falha={falha}
            onEscolher={(v) => {
              setQuantidade(numeroParaCampo(v));
              void adicionar(v);
            }}
          />
        </label>
        <div className="flex items-end gap-2">
          <Botao onClick={() => void adicionar()} disabled={salvando || !insumoId}>
            {salvando ? "Salvando…" : "Incluir"}
          </Botao>
          <button
            onClick={() => setAberto(false)}
            aria-label="Cancelar"
            className="rounded-lg p-2 text-muted hover:bg-line/60"
          >
            <X size={16} />
          </button>
        </div>
      </div>
      {criando && restaurante ? (
        <div className="mt-3">
          <FormIngrediente
            original={null}
            restauranteId={restaurante.id}
            faixas={config.faixasInsumo}
            pesos={config.pesosMedios}
            onCancelar={() => setCriando(false)}
            onSalvo={async (id) => {
              await onCriado();
              setInsumoId(id);
              setCriando(false);
            }}
          />
          <button type="button" onClick={() => setCriando(false)} className="mt-2 text-xs text-muted underline">
            Cancelar
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setCriando(true)} className="mt-3 text-xs font-semibold text-brand underline">
          Não está na lista? Cadastrar ingrediente novo
        </button>
      )}
    </div>
  );
}

/* ================================================================== *
 *  Criar um copo novo
 * ================================================================== */

function FormNovoCopo({
  onCriar,
  onCancelar,
}: {
  onCriar: (nome: string, tamanhoMl: number | null, preco: number | null, meioAMeio: boolean) => Promise<boolean>;
  onCancelar: () => void;
}) {
  const { v, t } = useVocab();
  const [nome, setNome] = useState("");
  const [ml, setMl] = useState("");
  const [preco, setPreco] = useState("");
  const [meio, setMeio] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    if (!nome.trim()) {
      setErro(t("Dê um nome {ao|à} {copo}."));
      return;
    }
    // Campos opcionais: vazio = não informado; preenchido errado = avisa.
    const lm = ml.trim() ? lerNumeroBR(ml) : null;
    const lp = preco.trim() ? lerNumeroBR(preco) : null;
    if (lm && !lm.ok) {
      setErro(lm.motivo === "ambiguo" ? `Tamanho: ${lm.mensagem} Escreva sem ponto, como 400.` : `Tamanho: ${lm.mensagem}`);
      return;
    }
    if (lp && !lp.ok) {
      setErro(lp.motivo === "ambiguo" ? `Preço: ${lp.mensagem} Escreva com vírgula, como 18,00.` : `Preço: ${lp.mensagem}`);
      return;
    }
    setErro(null);
    setSalvando(true);
    await onCriar(nome.trim(), lm ? Math.trunc(lm.valor) || null : null, lp ? lp.valor || null : null, meio);
    setSalvando(false);
  }

  return (
    <Card className="mb-5 border-brand/40">
      <h2 className="mb-3 text-sm font-bold text-ink">{t("{Novo|Nova} {copo}")}</h2>
      <form onSubmit={criar} className="grid gap-3 sm:grid-cols-3">
        <label className="sm:col-span-3">
          <Rotulo>Nome</Rotulo>
          <Input
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder={`Ex: ${v.exemploNome}`}
          />
        </label>
        {v.temMl && (
          <label>
            <Rotulo ajuda="Opcional">Tamanho (ml)</Rotulo>
            <Input
              inputMode="numeric"
              value={ml}
              onChange={(e) => setMl(e.target.value)}
              placeholder="400"
            />
          </label>
        )}
        <label>
          <Rotulo ajuda="Opcional — o que você cobra hoje">Preço de venda</Rotulo>
          <Input
            inputMode="decimal"
            value={preco}
            onChange={(e) => setPreco(e.target.value)}
            placeholder="Ex: 18,00"
          />
        </label>
        {v.nicho === "pizzaria" && (
          <label className="flex items-center gap-2 text-sm text-ink sm:col-span-3">
            <input type="checkbox" checked={meio} onChange={(e) => setMeio(e.target.checked)} className="h-4 w-4 accent-brand" />
            É meio a meio: vale o custo do sabor mais caro
          </label>
        )}
        {erro && <p className="text-sm font-medium text-loss sm:col-span-3">{erro}</p>}
        <div className="flex items-end gap-2">
          <Botao type="submit" disabled={salvando}>
            {salvando ? "Criando…" : t("Criar {copo}")}
          </Botao>
          <Botao type="button" variante="secundario" onClick={onCancelar}>
            Cancelar
          </Botao>
        </div>
      </form>
    </Card>
  );
}

/* ------------------------------------------------------------------ *
 *  Nome do copo, com "Renomear" no lugar
 * ------------------------------------------------------------------ */

function NomeDoCopo({
  nome,
  onSalvar,
  onDuplicar,
}: {
  nome: string;
  /** Devolvem a mensagem de erro, ou null se salvou. */
  onSalvar: (nome: string) => Promise<string | null>;
  onDuplicar: (nome: string) => Promise<string | null>;
}) {
  const { v, t } = useVocab();
  const [modo, setModo] = useState<"renomear" | "duplicar" | null>(null);
  const [valor, setValor] = useState(nome);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  function abrir(m: "renomear" | "duplicar") {
    setValor(m === "renomear" ? nome : `${nome} 2`.slice(0, 60));
    setErro(null);
    setModo(m);
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (modo === "renomear" && valor.trim() === nome.trim()) {
      setModo(null);
      return;
    }
    setSalvando(true);
    const problema = await (modo === "duplicar" ? onDuplicar : onSalvar)(valor);
    setSalvando(false);
    if (problema) setErro(problema);
    else setModo(null);
  }

  if (!modo) {
    const botao = "flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-brand ring-1 ring-line hover:bg-brand/5";
    return (
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="min-w-0 truncate text-lg font-extrabold text-brand-deep" title={nome}>
          {nome}
        </h2>
        <div className="flex gap-2">
          <button type="button" onClick={() => abrir("renomear")} className={botao}>
            <Pencil size={14} /> Renomear
          </button>
          <button type="button" onClick={() => abrir("duplicar")} className={botao}>
            <Copy size={14} /> Duplicar
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={salvar} className="rounded-2xl border border-profit bg-card p-4 ring-1 ring-profit/30">
      <label htmlFor="nome-item" className="text-xs font-semibold text-ink">
        {modo === "duplicar" ? "Nome da cópia" : t("Novo nome d{o|a} {copo}")}
      </label>
      <div className="mt-1.5 flex gap-2">
        <input
          id="nome-item"
          autoFocus
          value={valor}
          maxLength={60}
          onChange={(e) => {
            setValor(e.target.value);
            setErro(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") setModo(null);
          }}
          placeholder={`Ex.: ${v.exemploNome2}`}
          className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2.5 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
        />
        <button
          type="submit"
          disabled={salvando}
          className="flex shrink-0 items-center gap-1 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white hover:bg-brand-vivid disabled:opacity-60"
        >
          <Check size={15} /> {salvando ? "Salvando..." : modo === "duplicar" ? "Duplicar" : "Salvar"}
        </button>
        <button
          type="button"
          onClick={() => setModo(null)}
          aria-label="Cancelar"
          className="shrink-0 rounded-lg px-2 text-muted hover:bg-line/60"
        >
          <X size={16} />
        </button>
      </div>
      {erro && <p className="mt-2 text-xs font-medium text-loss">{erro}</p>}
      <p className="mt-2 text-[11px] text-muted">
        {modo === "duplicar"
          ? "Vai com os mesmos ingredientes, adicionais e lucro. Só o preço que você cobra hoje fica em branco."
          : t("Só o nome muda: ingredientes, adicionais e preços d{o|a} {copo} continuam iguais.")}
      </p>
    </form>
  );
}
