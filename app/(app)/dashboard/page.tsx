"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, TriangleAlert } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useApp, useVocab } from "@/components/AppContext";
import { traduzErroBanco } from "@/lib/erros";
import { brl, num, pct } from "@/lib/format";
import { lerNumeroBR, numeroParaCampo, type LeituraNumero } from "@/lib/numero";
import { AvisoNumero } from "@/components/AvisoNumero";
import {
  calcularCopo,
  contaDaVenda,
  DESCONTO_MAXIMO,
  resumoMeta,
  simularDesconto,
  type ResultadoCopo,
  type Situacao,
} from "@/lib/calculo";
import { emCadaCanal, faltaEntrega, noCanal, type Canal } from "@/lib/canais";
import {
  montarCardapioVisual,
  temPreco,
  type CardapioVisual as CardapioVisualDados,
  type ItemCardapio,
} from "@/lib/cardapioVisual";
import { carregarPlanejados } from "@/lib/planejados";
import type { ItemPlanejado } from "@/lib/progresso";
import { carregarTemplates, precosDeExemplo } from "@/lib/templates";
import {
  carregarCardapio,
  carregarGastoFixo,
  paraFichaCalc,
  type DadosCardapio,
  type FichaRow,
} from "@/lib/cardapio";
import { paraLojaCalc } from "@/lib/restaurante";
import { PageTitulo, Card, Input, Vazio } from "@/components/ui";
import { Ajuda } from "@/components/Ajuda";
import { ConviteGestao } from "@/components/FalarComLocus";
import { PiorCaso, PrecoPorCanal } from "@/components/PrecoPorCanal";
import { CardapioVisual } from "@/components/CardapioVisual";
import { MetaDoCopo } from "@/components/MetaDoCopo";
import { LucroPorCopo, PerguntaLucro } from "@/components/LucroPorCopo";
import { TextoPrecoAtual } from "@/components/PrecoDeHoje";
import { chaveLucro } from "@/lib/lucro";

/**
 * Etapa 4 — "Seus preços".
 *
 * O app terminava num painel de indicadores. O dono de açaiteria não
 * precisa de painel: ele precisa de um número para digitar no cardápio.
 * Então a tela responde uma frase — "coloque a R$ 20,90" — e só depois,
 * para quem quiser, abre a conta que levou até ali.
 *
 * Nenhum número desta tela é calculado aqui. Tudo vem de lib/calculo.
 */

const DESCONTO_PADRAO = 15;

export default function DashboardPage() {
  // useSearchParams (/dashboard?copo=...) pede um Suspense em volta.
  return (
    <Suspense fallback={null}>
      <Dashboard />
    </Suspense>
  );
}

function Dashboard() {
  const copoDoLink = useSearchParams().get("copo");
  const { restaurante, config, canais, principal: canal, contadores, carregando: carregandoApp, recarregarRestaurante, tutorialAberto } = useApp();
  const { v: vocab, t } = useVocab();
  const onde = noCanal(canal?.id ?? "ifood");
  const varios = canais.filter((c) => c.ativo).length > 1;
  const router = useRouter();

  const [dados, setDados] = useState<DadosCardapio | null>(null);
  const [exemplos, setExemplos] = useState<Map<string, number>>(new Map());
  const [planejados, setPlanejados] = useState<ItemPlanejado[]>([]);
  const [gastoFixo, setGastoFixo] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [abrirConta, setAbrirConta] = useState(false);
  // null = ninguém mexeu: começa no desconto habitual do lugar.
  const [desconto, setDesconto] = useState<number | null>(null);
  const [editandoMeta, setEditandoMeta] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    if (!restaurante) return;
    // Exemplos e planejados só completam a lista: sem eles, o preço sai igual.
    const semLista = (e: unknown) => {
      console.error("[dashboard] lista do cardápio:", e);
      return [];
    };
    const [d, g, modelos, p] = await Promise.all([
      carregarCardapio(supabase, restaurante.id),
      carregarGastoFixo(supabase, restaurante.id),
      carregarTemplates(supabase).catch(semLista),
      restaurante.itens_cardapio === null ? [] : carregarPlanejados(supabase, restaurante.id).catch(semLista),
    ]);
    setExemplos(precosDeExemplo(modelos));
    setPlanejados(p);
    setDados(d);
    setGastoFixo(g);
    setCarregando(false);
  }, [restaurante]);

  // Conta recém-criada: não há copo nem ingrediente, então esta tela só
  // teria um vazio a oferecer. Manda para onde o cardápio padrão espera.
  // Vale uma vez: no instante em que existe qualquer ingrediente, para.
  // (Com o tour guiado aberto, não: ele está mostrando esta tela.)
  useEffect(() => {
    if (!carregandoApp && !tutorialAberto && contadores.insumos === 0 && contadores.fichas === 0) {
      router.replace("/insumos");
    }
  }, [carregandoApp, tutorialAberto, contadores.insumos, contadores.fichas, router]);

  useEffect(() => {
    void (async () => {
      try {
        await carregar();
      } catch (e) {
        console.error("[dashboard] carregar:", e);
        setErro(traduzErroBanco(e as never, "carregar o seu resultado"));
        setCarregando(false);
      }
    })();
  }, [carregar]);

  /* ------------------------- o cálculo ------------------------------ */

  const cardapio = useMemo<CardapioVisualDados | null>(() => {
    if (!dados || !restaurante || !canal) return null;
    const calcular = (f: FichaRow) => (c: Canal) =>
      calcularCopo(paraFichaCalc(f, dados.insumoPorId), dados.calcPorId, paraLojaCalc(restaurante, gastoFixo, c));
    return montarCardapioVisual({
      fichas: dados.fichas,
      insumos: dados.insumos,
      insumoPorId: dados.insumoPorId,
      calcular: (f) => ({ r: calcular(f)(canal), precos: emCadaCanal(canais, calcular(f)) }),
      declarado: restaurante.itens_cardapio,
      planejados,
      exemplos,
      faixas: config.faixasInsumo,
      nicho: restaurante.nicho,
    });
  }, [dados, restaurante, gastoFixo, canais, canal, planejados, exemplos, config.faixasInsumo]);

  // Só o que tem ingrediente entra na conta desta tela.
  const itens = useMemo(() => (cardapio?.itens ?? []).filter((i) => i.r.custoIngredientes > 0), [cardapio]);
  // Conta incompleta ou lucro sem confirmação não têm preço confiável: ficam fora da lista e da meta.
  const comPreco = useMemo(() => itens.filter(temPreco), [itens]);

  const destaque = useMemo<ItemCardapio | null>(
    () => itens.find((i) => i.ficha.id === restaurante?.copo_principal) ?? comPreco[0] ?? itens[0] ?? null,
    [itens, comPreco, restaurante?.copo_principal]
  );
  const principal = destaque?.r ?? null;

  const meta = useMemo(
    () => resumoMeta(comPreco.map((i) => i.r), restaurante?.meta_mensal ?? null, gastoFixo),
    [comPreco, restaurante?.meta_mensal, gastoFixo]
  );
  // Para levar embora: cada lugar com preço, o principal primeiro.
  const paraLevar = useMemo(
    () =>
      canais
        .filter((c) => c.ativo && c.taxa !== null)
        .map(({ id }) => ({
          id,
          resultados: comPreco.flatMap((i) => i.precos.find((x) => x.canal.id === id)?.r ?? []),
        })),
    [canais, comPreco]
  );
  const lucro = useRef<HTMLDivElement>(null);

  /* ------------------------- gravações ------------------------------ */

  async function gravar(campos: Record<string, unknown>, acao: string) {
    if (!restaurante) return;
    setErro(null);
    const { error } = await supabase
      .from("restaurantes")
      .update(campos)
      .eq("id", restaurante.id);
    if (error) {
      console.error(`[dashboard] ${acao}:`, error);
      setErro(traduzErroBanco(error, acao));
      return;
    }
    await recarregarRestaurante();
  }

  async function gravarMetaDaFicha(fichaId: string, valor: number | null) {
    setErro(null);
    const { error } = await supabase
      .from("fichas_tecnicas")
      .update({ meta_lucro: valor })
      .eq("id", fichaId);
    if (error) {
      console.error("[dashboard] meta da ficha:", error);
      setErro(traduzErroBanco(error, t("salvar a meta dest{e|a} {copo}")));
      return;
    }
    setEditandoMeta(null);
    await carregar();
  }

  /** "Sim, quero R$ 50": vale para todos os copos com esse mesmo lucro. */
  async function confirmarLucro(r: ResultadoCopo) {
    setErro(null);
    const alvos = itens.filter((x) => x.estado === "lucro" && chaveLucro(x.r.metaLucro) === chaveLucro(r.metaLucro));
    const respostas = await Promise.all(
      alvos.map((x) =>
        supabase
          .from("fichas_tecnicas")
          .update({ alertas_confirmados: [...(x.ficha.alertas_confirmados ?? []), chaveLucro(x.r.metaLucro)] })
          .eq("id", x.ficha.id)
      )
    );
    const falhou = respostas.find((x) => x.error);
    if (falhou?.error) {
      console.error("[dashboard] confirmar lucro:", falhou.error);
      setErro(traduzErroBanco(falhou.error, "salvar sua resposta"));
    }
    await carregar();
  }

  /* --------------------------- render ------------------------------- */

  if (carregando) {
    return (
      <>
        <Cabecalho onde={onde} varios={varios} />
        <div className="flex h-32 items-center justify-center text-muted">Carregando…</div>
      </>
    );
  }

  if (!restaurante || !canal) return null;

  if (!cardapio || itens.length === 0) {
    return (
      <>
        <Cabecalho onde={onde} varios={varios} />
        {erro && <Erro msg={erro} />}
        <Vazio>
          {t("Ainda não há {copo} {montado|montada} para calcular.")}{" "}
          <Link href="/fichas" className="font-semibold text-brand underline">
            {t("Montar {meus|minhas} {copos}")}
          </Link>
          .
        </Vazio>
      </>
    );
  }

  const semGastoFixo = !restaurante.copos_mes || restaurante.copos_mes <= 0;

  return (
    <>
      <Cabecalho onde={onde} varios={varios} />
      {erro && <Erro msg={erro} />}

      <div className="space-y-4">
        {canal.id === "ifood" && !restaurante.plataforma && (
          <div className="flex items-start gap-3 rounded-2xl border border-warn/30 bg-warn-soft p-4">
            <TriangleAlert size={18} className="mt-0.5 shrink-0 text-warn" />
            <p className="text-sm text-ink">
              Você ainda não conferiu onde vende. O preço do iFood usa uma taxa de{" "}
              <strong>{num(canal.taxa ?? 0, 1)} %</strong>, que pode não ser a sua.{" "}
              <Link href="/custos-fixos" className="font-semibold text-brand underline">
                Conferir onde eu vendo
              </Link>
            </p>
          </div>
        )}

        {canais.some(faltaEntrega) && (
          <div className="flex items-start gap-3 rounded-2xl border border-warn/30 bg-warn-soft p-4">
            <TriangleAlert size={18} className="mt-0.5 shrink-0 text-warn" />
            <p className="text-sm text-ink">
              <strong>Falta o custo da entrega.</strong> A 99 cobra cada entrega que faz para você, e isso ainda está
              fora do preço do 99Food.{" "}
              <Link href="/custos-fixos" className="font-semibold text-brand underline">
                Dizer quanto é
              </Link>
            </p>
          </div>
        )}

        {/* ============ 1. Meta de lucro por copo ============ */}
        <div ref={lucro} className="scroll-mt-4">
          <LucroPorCopo
            key={`loja-${restaurante.meta_lucro}`}
            valor={restaurante.meta_lucro}
            exemplo={destaque && temPreco(destaque) ? principal : null}
            canal={canal.id}
            onSalvar={(v) => gravar({ meta_lucro: v }, t("salvar o lucro por {copo}"))}
          />
        </div>

        {/* Gasto fixo sem divisor: ficou FORA do preço. Pede o número aqui mesmo. */}
        {semGastoFixo && gastoFixo > 0 && (
          <CoposPorMes
            gasto={gastoFixo}
            onSalvar={(v) => gravar({ copos_mes: v }, t("salvar {os|as} {copos} por mês"))}
          />
        )}

        {/* ============ 2. Cartão principal ============ */}
        {destaque?.estado === "incompleto" && <AvisoIncompleto item={destaque} />}

        {principal && destaque?.estado === "lucro" && (
          <>
            <PerguntaLucro
              r={principal}
              onSim={() => confirmarLucro(principal)}
              onMudar={() => {
                if (principal.metaPropria) setEditandoMeta(principal.fichaId);
                else lucro.current?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
            />
            {editandoMeta === principal.fichaId && (
              <MetaDoCopo
                key={principal.fichaId}
                r={principal}
                metaDaLoja={restaurante.meta_lucro}
                onSalvar={(v) => gravarMetaDaFicha(principal.fichaId, v)}
                onCancelar={() => setEditandoMeta(null)}
              />
            )}
          </>
        )}

        {principal && destaque && temPreco(destaque) && (
          <div data-tour="preco-ifood" className="overflow-hidden rounded-2xl bg-brand-deep text-white">
            <div className="p-5">
              <p className="text-xs uppercase tracking-wide text-white/70">
                {principal.nome}
              </p>
              <p className="mt-1 text-3xl font-extrabold leading-tight sm:text-4xl">
                Coloque a {brl(principal.precoTabela)} {onde}.
              </p>
              {principal.descontoPct > 0 && (
                <p className="mt-3 text-sm leading-relaxed text-white/85">
                  Com os seus {num(principal.descontoPct, principal.descontoPct % 1 === 0 ? 0 : 1)} % de desconto, o cliente paga{" "}
                  <strong className="text-white">{brl(principal.precoSugerido)}</strong>.
                </p>
              )}
              <p className="mt-3 text-sm leading-relaxed text-white/85">
                Depois {principal.taxa > 0 && <>da taxa {canal.id === "balcao" ? "da maquininha" : "do app"}, </>}
                {principal.entrega > 0 && <>da entrega, </>}{t("do custo d{o|a} {copo}")}
                {!semGastoFixo && <> e da sua parte dos gastos fixos</>}, sobram{" "}
                <strong className="text-accent">{brl(principal.sobra)}</strong> pra você em
                cada venda.
              </p>

              {semGastoFixo && gastoFixo === 0 && (
                <p className="mt-2 text-xs text-white/60">
                  Esta conta está sem os gastos fixos.{" "}
                  <Link href="/custos-fixos" className="underline">
                    {t("Informar aluguel e {copos} por mês")}
                  </Link>
                  .
                </p>
              )}

              {varios && <PrecoPorCanal precos={destaque.precos} escuro className="mt-4" />}
              <PiorCaso precos={destaque.precos} escuro className="mt-2" />
              {varios && canais.some((c) => c.ativo && c.id === "balcao") && (
                <div className="mt-2">
                  <Ajuda sobre="balcao" escuro texto="Por que o preço do aplicativo é maior?" />
                </div>
              )}

              {destaque.precos.map(
                ({ canal: c, r }) =>
                  r !== null &&
                  r.entrega > 0 && (
                    <p key={c.id} className="mt-2 text-xs text-white/70">
                      O preço do 99Food inclui {brl(r.entrega)} de entrega em cada item.{" "}
                      <Link href="/custos-fixos" className="underline">
                        Ajustar
                      </Link>
                    </p>
                  )
              )}

              <TextoPrecoAtual r={principal} canal={canal.id} className="mt-3" />

              <button
                onClick={() => setAbrirConta((v) => !v)}
                aria-expanded={abrirConta}
                className="mt-4 flex items-center gap-1 text-sm font-semibold text-accent hover:underline"
              >
                Ver a conta completa
                <ChevronDown
                  size={16}
                  className={`transition-transform ${abrirConta ? "rotate-180" : ""}`}
                />
              </button>
            </div>

            {abrirConta && <ContaAberta r={principal} />}
          </div>
        )}

        {/* ============ 3. O cardápio inteiro ============ */}
        <CardapioVisual
          key={copoDoLink ?? "cardapio"}
          dados={cardapio}
          canais={canais.filter((c) => c.ativo)}
          paraLevar={paraLevar}
          nomeLoja={restaurante.nome_loja || restaurante.nome}
          destaqueId={principal?.fichaId ?? null}
          metaDaLoja={restaurante.meta_lucro}
          abrirId={copoDoLink}
          onDestacar={(id) => {
            void gravar({ copo_principal: id }, t("trocar {o|a} {copo} em destaque"));
            lucro.current?.scrollIntoView({ behavior: "smooth", block: "start" });
          }}
          onMeta={gravarMetaDaFicha}
        />

        {/* ============ 4. Meta mensal ============ */}
        <Card>
          <label className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-ink">Quero tirar por mês</span>
            <span className="flex items-center gap-1">
              <span className="text-sm font-semibold text-muted">R$</span>
              <CampoMeta
                key={`mensal-${restaurante.meta_mensal ?? ""}`}
                inicial={restaurante.meta_mensal}
                placeholder="3.000"
                onSalvar={(v) =>
                  gravar({ meta_mensal: v > 0 ? v : null }, "salvar a meta do mês")
                }
              />
            </span>
          </label>

          <div className="mt-3 rounded-xl bg-surface px-4 py-3 ring-1 ring-line">
            {!meta.possivel ? (
              <p className="text-sm text-muted">
                {restaurante.meta_mensal
                  ? comPreco.length === 0
                    ? itens.some((i) => i.estado === "lucro")
                      ? "Responda à pergunta do lucro para a gente fazer esta conta."
                      : "Confira o cadastro dos itens para a gente fazer esta conta."
                    : t("Com os preços de agora {nenhum|nenhuma} {copo} sobra dinheiro, então não há conta a fazer. Revise os custos.")
                  : t("Diga quanto quer tirar por mês e a gente calcula {quantos|quantas} {copos}.")}
              </p>
            ) : (
              <p className="text-sm text-ink">
                Com esses preços, você precisa vender{" "}
                <strong className="text-brand-deep">
                  {meta.coposNecessarios} {vocab.copos} no mês
                </strong>{" "}
                — {t("{uns|umas}")} <strong className="text-brand-deep">{meta.coposPorDia} por dia</strong>.
                {gastoFixo > 0 && <> Já com os {brl(gastoFixo)} de gastos do mês pagos.</>}
                {varios && <> Conta feita como se {t("{todos|todas}")} saíssem {onde}.</>}
              </p>
            )}
          </div>
        </Card>

        {/* ============ 5. Simulador de desconto ============ */}
        {principal && destaque && temPreco(destaque) && (
          <Card>
            <h2 className="text-sm font-bold text-ink">E se eu der desconto {onde}?</h2>
            <SimuladorDesconto
              r={principal}
              desconto={desconto ?? (principal.descontoPct || DESCONTO_PADRAO)}
              onDesconto={setDesconto}
            />
          </Card>
        )}

        {/* ============ 6. A conta nova, para quem ainda não usa ============ */}
        {restaurante.regra_cmv !== 2 && contadores.paraRevisar === 0 && comPreco.length > 0 && (
          <Link href="/nova-conta" className="block rounded-2xl border border-line bg-card p-5 hover:bg-line/20">
            <span className="block text-sm font-bold text-ink">Tem uma conta nova para o seu custo</span>
            <span className="mt-1 block text-sm text-muted">
              Ela olha o que o cliente costuma pegar, e não só os adicionais mais caros.{" "}
              <span className="font-semibold text-brand underline">{t("Comparar {copo} por {copo}")}</span>
            </span>
          </Link>
        )}

        <ConviteGestao />
      </div>
    </>
  );
}

function Cabecalho({ onde, varios }: { onde: string; varios: boolean }) {
  return (
    <PageTitulo
      etapa="Etapa 4 de 4"
      titulo={varios ? "Seus preços" : `Seu preço ${onde}`}
      subtitulo="O número para digitar no cardápio, já descontada a taxa de cada lugar."
    />
  );
}

function Erro({ msg }: { msg: string }) {
  return (
    <p className="mb-4 rounded-lg border border-loss/30 bg-loss-soft px-4 py-3 text-sm font-medium text-loss">
      {msg}
    </p>
  );
}

/* ================================================================== *
 *  A conta aberta (dentro do cartão escuro)
 * ================================================================== */

function ContaAberta({ r }: { r: ResultadoCopo }) {
  const { t } = useVocab();
  return (
    <div className="border-t border-white/15 bg-black/15 px-5 py-4 text-sm">
      <dl className="space-y-1.5">
        {r.descontoPct > 0 && (
          <>
            <Linha rotulo="Preço da tabela" valor={brl(r.precoTabela)} />
            <Linha rotulo="O cliente paga, com o desconto" valor={brl(r.precoSugerido)} forte />
          </>
        )}
        <Linha rotulo={t("Custo d{o|a} {copo}")} valor={brl(r.custoCopo)} />
        <Linha
          rotulo="Sua parte dos gastos fixos"
          valor={r.fixoPorCopo > 0 ? brl(r.fixoPorCopo) : "não informado"}
        />
        <Linha rotulo="Custo total" valor={brl(r.custoTotal)} forte />
        {r.taxa > 0 && (
          <Linha rotulo={`Taxa (${num(r.taxa, 1)} %)`} valor={brl(contaDaVenda(r).find((p) => p.chave === "taxa")?.valor ?? 0)} />
        )}
        {r.entrega > 0 && <Linha rotulo="Entrega, por item" valor={brl(r.entrega)} />}
        <Linha rotulo={t("Custo d{o|a} {copo} sobre o preço")} valor={pct(r.cmvPct)} />
        <Linha rotulo="Quanto sobra do preço" valor={pct(r.margemPct)} />
      </dl>

      <p className="mt-3 rounded-lg bg-loss/25 px-3 py-2 text-xs text-white">
        Abaixo de <strong>{brl(r.piso)}</strong> você paga pra vender.
      </p>
    </div>
  );
}

function Linha({
  rotulo,
  valor,
  forte = false,
}: {
  rotulo: string;
  valor: string;
  forte?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className={forte ? "font-semibold text-white" : "text-white/70"}>{rotulo}</dt>
      <dd className={forte ? "font-extrabold text-white" : "font-medium text-white/90"}>
        {valor}
      </dd>
    </div>
  );
}

/* ================================================================== *
 *  Simulador de desconto
 * ================================================================== */

const CORES: Record<Situacao, string> = {
  ganha: "text-profit",
  empata: "text-muted",
  perde: "text-loss",
};

function SimuladorDesconto({
  r,
  desconto,
  onDesconto,
}: {
  r: ResultadoCopo;
  desconto: number;
  onDesconto: (v: number) => void;
}) {
  const d = simularDesconto(r, desconto);

  return (
    <>
      <div className="mt-3 flex items-center gap-3">
        <input
          type="range"
          min={0}
          max={DESCONTO_MAXIMO}
          step={r.descontoPct % 5 === 0 ? 5 : 1}
          value={desconto}
          onChange={(e) => onDesconto(Number(e.target.value))}
          aria-label="Desconto, em porcentagem"
          className="h-2 flex-1 cursor-pointer appearance-none rounded-full bg-line accent-brand"
        />
        <span className="w-12 shrink-0 text-right text-sm font-bold text-brand-deep">
          {desconto} %
        </span>
      </div>

      <p className="mt-4 text-sm leading-relaxed text-ink">
        {d.situacao === "ganha" && (
          <>
            O {r.nome.toLowerCase()} vai a <strong>{brl(d.preco)}</strong> e você ainda
            ganha <strong className={CORES.ganha}>{brl(d.sobra)}</strong>.
          </>
        )}
        {d.situacao === "empata" && (
          <>
            O {r.nome.toLowerCase()} vai a <strong>{brl(d.preco)}</strong> e{" "}
            <strong className={CORES.empata}>empata</strong> — não ganha nem perde.
          </>
        )}
        {d.situacao === "perde" && (
          <>
            O {r.nome.toLowerCase()} vai a <strong>{brl(d.preco)}</strong> e{" "}
            <strong className={CORES.perde}>
              você paga {brl(Math.abs(d.sobra))} pra vender
            </strong>
            .
          </>
        )}
      </p>

      <p className="mt-2 text-xs text-muted">
        Abaixo de <strong className="text-ink">{brl(r.piso)}</strong> você paga pra vender.
      </p>
    </>
  );
}

/* ================================================================== *
 *  Campos de meta
 * ================================================================== */

function CampoMeta({
  inicial,
  placeholder,
  onSalvar,
}: {
  inicial: number | null;
  placeholder?: string;
  onSalvar: (valor: number) => Promise<void> | void;
}) {
  const [valor, setValor] = useState(() =>
    inicial === null || inicial === undefined ? "" : String(inicial).replace(".", ",")
  );
  const [salvando, setSalvando] = useState(false);
  const [falha, setFalha] = useState<Extract<LeituraNumero, { ok: false }> | null>(null);

  async function gravar(n: number) {
    setFalha(null);
    if (inicial !== null && Math.abs(n - inicial) < 0.005) return;
    setSalvando(true);
    await onSalvar(n);
    setSalvando(false);
  }

  async function salvar() {
    const texto = valor.trim();
    if (texto === "") {
      if (inicial !== null) {
        setSalvando(true);
        await onSalvar(0);
        setSalvando(false);
      }
      return;
    }
    const r = lerNumeroBR(texto);
    if (!r.ok) {
      setFalha(r);
      return;
    }
    await gravar(r.valor);
  }

  return (
    <span className="inline-block">
    <Input
      inputMode="decimal"
      className="w-24 font-semibold"
      value={valor}
      disabled={salvando}
      placeholder={placeholder}
      onChange={(e) => {
        setValor(e.target.value);
        setFalha(null);
      }}
      onBlur={() => void salvar()}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
      }}
    />
    <AvisoNumero
      falha={falha}
      onEscolher={(v) => {
        setValor(numeroParaCampo(v));
        void gravar(v);
      }}
    />
    </span>
  );
}

function CoposPorMes({ gasto, onSalvar }: { gasto: number; onSalvar: (v: number) => Promise<void> }) {
  const { t } = useVocab();
  return (
    <div className="rounded-2xl border border-warn/30 bg-warn-soft p-4">
      <label className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-ink">
        <span>
          Seus <strong>{brl(gasto)}</strong> de gastos do mês estão <strong>fora do preço</strong>. {t("{Quantos|Quantas} {copos} você vende por mês?")}
        </span>
        <CampoMeta
          inicial={null}
          placeholder="Ex: 400"
          onSalvar={async (v) => {
            if (Math.trunc(v) > 0) await onSalvar(Math.trunc(v));
          }}
        />
      </label>
    </div>
  );
}

/** Cartão no lugar do preço quando o cadastro do copo está pela metade. */
function AvisoIncompleto({ item }: { item: ItemCardapio }) {
  const { t } = useVocab();
  const texto: Record<NonNullable<ItemCardapio["motivo"]>, string> = {
    vazio: "Est{e|a} {copo} ainda não tem nada dentro.",
    ingrediente_sumiu: "Um ingrediente dest{e|a} {copo} saiu da sua lista. Abra {o|a} {copo} e troque ou tire esse item.",
    bloqueio: "Um ingrediente dest{e|a} {copo} está sem preço ou sem quantidade.",
    sem_comida: "Est{e|a} {copo} só tem embalagem. Falta colocar a comida.",
    sem_embalagem: "Est{e|a} {copo} está sem embalagem. Coloque {asEmbalagens}.",
    item_incompleto: "Um dos itens deste combo ainda não está pronto. Termine {ele|ela} primeiro, ou tire do combo.",
  };
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-warn/30 bg-warn-soft p-5">
      <TriangleAlert size={20} className="mt-0.5 shrink-0 text-warn" />
      <div>
        <p className="text-xs uppercase tracking-wide text-muted">{item.ficha.nome_prato}</p>
        <p className="mt-1 text-lg font-extrabold text-ink">Confira o cadastro</p>
        <p className="mt-1 text-sm text-ink">
          {item.motivo && t(texto[item.motivo])} Do jeito que está, o preço sairia errado, então a gente não sugere nenhum.
        </p>
        <Link
          href={item.motivo === "bloqueio" ? "/insumos" : `/fichas?copo=${item.ficha.id}`}
          className="mt-3 inline-block text-sm font-semibold text-brand underline"
        >
          {item.motivo === "bloqueio" ? "Abrir os ingredientes" : t("Abrir est{e|a} {copo}")}
        </Link>
      </div>
    </div>
  );
}
