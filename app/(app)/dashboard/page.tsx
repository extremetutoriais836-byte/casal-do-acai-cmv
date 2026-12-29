"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, Pencil, TriangleAlert } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/components/AppContext";
import { traduzErroBanco } from "@/lib/erros";
import { brl, num, pct } from "@/lib/format";
import { lerNumeroBR, numeroParaCampo, type LeituraNumero } from "@/lib/numero";
import { AvisoNumero } from "@/components/AvisoNumero";
import {
  calcularCopo,
  resumoMeta,
  simularDesconto,
  type ResultadoCopo,
  type Situacao,
} from "@/lib/calculo";
import { emCadaCanal, faltaEntrega, noCanal, type Canal, type PrecoNoCanal } from "@/lib/canais";
import {
  carregarCardapio,
  carregarGastoFixo,
  paraFichaCalc,
  type DadosCardapio,
  type FichaRow,
} from "@/lib/cardapio";
import { paraLojaCalc } from "@/lib/restaurante";
import { PageTitulo, Card, Input, Vazio } from "@/components/ui";
import { PrecoPorCanal } from "@/components/PrecoPorCanal";
import { LevarOsPrecos } from "@/components/LevarOsPrecos";
import { LucroPorCopo, PerguntaLucro } from "@/components/LucroPorCopo";
import { TextoPrecoAtual } from "@/components/PrecoDeHoje";
import { chaveLucro, perguntarLucro } from "@/lib/lucro";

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
  const { restaurante, canais, principal: canal, contadores, carregando: carregandoApp, recarregarRestaurante, tutorialAberto } = useApp();
  const onde = noCanal(canal?.id ?? "ifood");
  const varios = canais.filter((c) => c.ativo).length > 1;
  const router = useRouter();

  const [dados, setDados] = useState<DadosCardapio | null>(null);
  const [gastoFixo, setGastoFixo] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [abrirConta, setAbrirConta] = useState(false);
  const [desconto, setDesconto] = useState(DESCONTO_PADRAO);
  const [editandoMeta, setEditandoMeta] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    if (!restaurante) return;
    const [d, g] = await Promise.all([
      carregarCardapio(supabase, restaurante.id),
      carregarGastoFixo(supabase, restaurante.id),
    ]);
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

  const { resultados, porCanal } = useMemo(() => {
    const vazio = { resultados: [] as ResultadoCopo[], porCanal: new Map<string, PrecoNoCanal[]>() };
    if (!dados || !restaurante || !canal) return vazio;
    const calcular = (f: FichaRow) => (c: Canal) =>
      calcularCopo(paraFichaCalc(f, dados.insumoPorId), dados.calcPorId, paraLojaCalc(restaurante, gastoFixo, c));
    return {
      // Copo sem ingrediente nenhum não tem preço a sugerir.
      resultados: dados.fichas.map((f) => calcular(f)(canal)).filter((r) => r.custoIngredientes > 0),
      porCanal: new Map(dados.fichas.map((f) => [f.id, emCadaCanal(canais, calcular(f))])),
    };
  }, [dados, restaurante, gastoFixo, canais, canal]);

  const principal = useMemo<ResultadoCopo | null>(() => {
    if (resultados.length === 0) return null;
    return (
      resultados.find((r) => r.fichaId === restaurante?.copo_principal) ?? resultados[0]
    );
  }, [resultados, restaurante?.copo_principal]);

  const outros = useMemo(
    () => resultados.filter((r) => r.fichaId !== principal?.fichaId),
    [resultados, principal]
  );

  // Lucro acima de 2× o custo, sem o "sim" do lojista: pergunta no lugar do preço.
  const confirmados = useMemo(
    () => new Map((dados?.fichas ?? []).map((f) => [f.id, f.alertas_confirmados ?? []])),
    [dados]
  );
  const perguntar = useCallback(
    (r: ResultadoCopo) => perguntarLucro(r, confirmados.get(r.fichaId)),
    [confirmados]
  );
  const temPreco = useCallback((r: ResultadoCopo) => !r.incompleto && !perguntar(r), [perguntar]);

  // Conta incompleta ou lucro sem confirmação não têm preço confiável: ficam fora da lista e da meta.
  const comPreco = useMemo(() => resultados.filter(temPreco), [resultados, temPreco]);

  const meta = useMemo(
    () => resumoMeta(comPreco, restaurante?.meta_mensal ?? null, gastoFixo),
    [comPreco, restaurante?.meta_mensal, gastoFixo]
  );
  // Para levar embora: cada lugar com preço, o principal primeiro.
  const paraLevar = useMemo(
    () =>
      canais
        .filter((c) => c.ativo && c.taxa !== null)
        .map(({ id }) => ({
          id,
          resultados: comPreco.flatMap((r) => porCanal.get(r.fichaId)?.find((x) => x.canal.id === id)?.r ?? []),
        })),
    [canais, comPreco, porCanal]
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
      setErro(traduzErroBanco(error, "salvar a meta deste copo"));
      return;
    }
    setEditandoMeta(null);
    await carregar();
  }

  /** "Sim, quero R$ 50": vale para todos os copos com esse mesmo lucro. */
  async function confirmarLucro(r: ResultadoCopo) {
    setErro(null);
    const alvos = resultados.filter((x) => perguntar(x) && chaveLucro(x.metaLucro) === chaveLucro(r.metaLucro));
    const respostas = await Promise.all(
      alvos.map((x) =>
        supabase
          .from("fichas_tecnicas")
          .update({ alertas_confirmados: [...(confirmados.get(x.fichaId) ?? []), chaveLucro(x.metaLucro)] })
          .eq("id", x.fichaId)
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

  if (resultados.length === 0) {
    return (
      <>
        <Cabecalho onde={onde} varios={varios} />
        {erro && <Erro msg={erro} />}
        <Vazio>
          Ainda não há copo montado para calcular.{" "}
          <Link href="/fichas" className="font-semibold text-brand underline">
            Montar meus copos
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
            exemplo={principal && temPreco(principal) ? principal : null}
            canal={canal.id}
            onSalvar={(v) => gravar({ meta_lucro: v }, "salvar o lucro por copo")}
          />
        </div>

        {/* Gasto fixo sem divisor: ficou FORA do preço. Pede o número aqui mesmo. */}
        {semGastoFixo && gastoFixo > 0 && (
          <CoposPorMes
            gasto={gastoFixo}
            onSalvar={(v) => gravar({ copos_mes: v }, "salvar os copos por mês")}
          />
        )}

        {/* ============ 2. Cartão principal ============ */}
        {principal?.incompleto && <AvisoIncompleto nome={principal.nome} />}

        {principal && perguntar(principal) && (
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

        {principal && temPreco(principal) && (
          <div data-tour="preco-ifood" className="overflow-hidden rounded-2xl bg-brand-deep text-white">
            <div className="p-5">
              <p className="text-xs uppercase tracking-wide text-white/70">
                {principal.nome}
              </p>
              <p className="mt-1 text-3xl font-extrabold leading-tight sm:text-4xl">
                Coloque a {brl(principal.precoSugerido)} {onde}.
              </p>
              <p className="mt-3 text-sm leading-relaxed text-white/85">
                Depois {principal.taxa > 0 && <>da taxa {canal.id === "balcao" ? "da maquininha" : "do app"}, </>}
                {principal.entrega > 0 && <>da entrega, </>}do custo do copo
                {!semGastoFixo && <> e da sua parte dos gastos fixos</>}, sobram{" "}
                <strong className="text-accent">{brl(principal.sobra)}</strong> pra você em
                cada venda.
              </p>

              {semGastoFixo && gastoFixo === 0 && (
                <p className="mt-2 text-xs text-white/60">
                  Esta conta está sem os gastos fixos.{" "}
                  <Link href="/custos-fixos" className="underline">
                    Informar aluguel e copos por mês
                  </Link>
                  .
                </p>
              )}

              {varios && <PrecoPorCanal precos={porCanal.get(principal.fichaId) ?? []} escuro className="mt-4" />}

              {porCanal.get(principal.fichaId)?.map(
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

        {/* ============ 3. Os outros copos ============ */}
        {outros.length > 0 && (
          <Card>
            <h2 className="mb-1 text-sm font-bold text-ink">Seus outros copos</h2>
            <p className="mb-3 text-xs text-muted">
              Toque em um para ele virar o destaque desta tela.
            </p>
            <ul className="divide-y divide-line">
              {outros.map((r) => (
                <li key={r.fichaId} className="flex items-center gap-2 py-1">
                  <button
                    onClick={() =>
                      gravar({ copo_principal: r.fichaId }, "trocar o copo em destaque")
                    }
                    className={`flex min-w-0 flex-1 justify-between gap-x-3 rounded-lg px-1 py-2 text-left hover:bg-line/30 ${
                      varios && temPreco(r) ? "flex-col gap-y-2" : "items-center"
                    }`}
                  >
                    <span className="min-w-0 max-w-full flex-1 truncate text-sm font-medium text-ink">
                      {r.nome}
                      {r.metaPropria && (
                        <span className="ml-2 text-[10px] font-semibold uppercase text-muted">
                          sobra {brl(r.metaLucro)}
                        </span>
                      )}
                    </span>
                    {r.incompleto ? (
                      <span className="shrink-0 rounded-full bg-warn-soft px-2 py-0.5 text-[11px] font-bold text-warn">
                        conta incompleta
                      </span>
                    ) : perguntar(r) ? (
                      <span className="shrink-0 rounded-full bg-warn-soft px-2 py-0.5 text-[11px] font-bold text-warn">
                        confira o lucro
                      </span>
                    ) : varios ? (
                      <PrecoPorCanal precos={porCanal.get(r.fichaId) ?? []} className="w-full" />
                    ) : (
                      <span className="shrink-0 text-right">
                        <span className="block text-sm font-bold text-brand-deep">
                          {brl(r.precoSugerido)}
                        </span>
                        <span className="block text-[11px] text-profit">
                          sobra {brl(r.sobra)}
                        </span>
                      </span>
                    )}
                  </button>
                  <button
                    onClick={() =>
                      setEditandoMeta(editandoMeta === r.fichaId ? null : r.fichaId)
                    }
                    aria-label={`Mudar quanto sobra só no ${r.nome}`}
                    className="shrink-0 rounded-lg p-2 text-muted hover:bg-line/60 hover:text-brand"
                  >
                    <Pencil size={14} />
                  </button>
                </li>
              ))}
            </ul>

            {editandoMeta && editandoMeta !== principal?.fichaId && (
              <MetaDoCopo
                key={editandoMeta}
                r={resultados.find((x) => x.fichaId === editandoMeta)!}
                metaDaLoja={restaurante.meta_lucro}
                onSalvar={(v) => gravarMetaDaFicha(editandoMeta, v)}
                onCancelar={() => setEditandoMeta(null)}
              />
            )}
          </Card>
        )}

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
                    ? "Responda à pergunta do lucro, ali em cima, para a gente fazer esta conta."
                    : "Com os preços de agora nenhum copo sobra dinheiro, então não há conta a fazer. Revise os custos."
                  : "Diga quanto quer tirar por mês e a gente calcula quantos copos."}
              </p>
            ) : (
              <p className="text-sm text-ink">
                Com esses preços, você precisa vender{" "}
                <strong className="text-brand-deep">
                  {meta.coposNecessarios} copos no mês
                </strong>{" "}
                — uns <strong className="text-brand-deep">{meta.coposPorDia} por dia</strong>.
                {gastoFixo > 0 && <> Já com os {brl(gastoFixo)} de gastos do mês pagos.</>}
                {varios && <> Conta feita como se todos saíssem {onde}.</>}
              </p>
            )}
          </div>
        </Card>

        {/* ============ 5. Simulador de desconto ============ */}
        {principal && temPreco(principal) && (
          <Card>
            <h2 className="text-sm font-bold text-ink">E se eu der desconto {onde}?</h2>
            <SimuladorDesconto
              r={principal}
              desconto={desconto}
              onDesconto={setDesconto}
            />
          </Card>
        )}

        {/* ============ 6. Levar os preços ============ */}
        <LevarOsPrecos
          canais={paraLevar}
          nomeLoja={restaurante.nome_loja || restaurante.nome}
        />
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
  return (
    <div className="border-t border-white/15 bg-black/15 px-5 py-4 text-sm">
      <dl className="space-y-1.5">
        <Linha rotulo="Custo do copo" valor={brl(r.custoCopo)} />
        <Linha
          rotulo="Sua parte dos gastos fixos"
          valor={r.fixoPorCopo > 0 ? brl(r.fixoPorCopo) : "não informado"}
        />
        <Linha rotulo="Custo total" valor={brl(r.custoTotal)} forte />
        {r.taxa > 0 && (
          <Linha rotulo={`Taxa (${num(r.taxa, 1)} %)`} valor={brl(r.precoSugerido - r.precoSugerido * r.fator)} />
        )}
        {r.entrega > 0 && <Linha rotulo="Entrega, por item" valor={brl(r.entrega)} />}
        <Linha rotulo="Custo do copo sobre o preço" valor={pct(r.cmvPct)} />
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
          max={50}
          step={5}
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

function MetaDoCopo({
  r,
  metaDaLoja,
  onSalvar,
  onCancelar,
}: {
  r: ResultadoCopo;
  metaDaLoja: number;
  onSalvar: (valor: number | null) => Promise<void>;
  onCancelar: () => void;
}) {
  const [valor, setValor] = useState(() => String(r.metaLucro).replace(".", ","));
  const [falha, setFalha] = useState<Extract<LeituraNumero, { ok: false }> | null>(null);

  return (
    <div className="mt-3 rounded-xl border border-brand/30 bg-surface p-3">
      <p className="text-xs font-semibold text-ink">Quanto você quer que sobre só no {r.nome}?</p>
      <p className="mt-0.5 text-xs text-muted">
        R$ {String(metaDaLoja).replace(".", ",")} no copo pequeno não é o mesmo que no de
        1 litro.
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-muted">R$</span>
        <Input
          inputMode="decimal"
          className="w-24"
          value={valor}
          onChange={(e) => {
            setValor(e.target.value);
            setFalha(null);
          }}
          aria-label={`Quanto sobra no ${r.nome}`}
        />
        <button
          onClick={() => {
            const l = lerNumeroBR(valor);
            if (!l.ok) {
              setFalha(l);
              return;
            }
            void onSalvar(l.valor);
          }}
          className="rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white hover:bg-brand-vivid"
        >
          Salvar
        </button>
        {r.metaPropria && (
          <button
            onClick={() => void onSalvar(null)}
            className="text-xs font-medium text-muted underline hover:text-ink"
          >
            usar o mesmo da loja
          </button>
        )}
        <button
          onClick={onCancelar}
          className="text-xs font-medium text-muted underline hover:text-ink"
        >
          cancelar
        </button>
      </div>
      <div>
        <AvisoNumero
          falha={falha}
          onEscolher={(v) => {
            setValor(numeroParaCampo(v));
            setFalha(null);
            void onSalvar(v);
          }}
        />
      </div>
    </div>
  );
}

function CoposPorMes({ gasto, onSalvar }: { gasto: number; onSalvar: (v: number) => Promise<void> }) {
  return (
    <div className="rounded-2xl border border-warn/30 bg-warn-soft p-4">
      <label className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-ink">
        <span>
          Seus <strong>{brl(gasto)}</strong> de gastos do mês estão <strong>fora do preço</strong>. Quantos copos você
          vende por mês?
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

/** Cartão no lugar do preço quando um item do copo não existe mais no estoque. */
function AvisoIncompleto({ nome }: { nome: string }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-warn/30 bg-warn-soft p-5">
      <TriangleAlert size={20} className="mt-0.5 shrink-0 text-warn" />
      <div>
        <p className="text-xs uppercase tracking-wide text-muted">{nome}</p>
        <p className="mt-1 text-lg font-extrabold text-ink">Conta incompleta</p>
        <p className="mt-1 text-sm text-ink">
          Um ingrediente deste copo saiu da sua lista. Sem ele, o preço sairia errado, então
          a gente não sugere nenhum. Abra o copo e troque ou tire esse item.
        </p>
        <Link
          href="/fichas"
          className="mt-3 inline-block text-sm font-semibold text-brand underline"
        >
          Abrir Meus copos
        </Link>
      </div>
    </div>
  );
}
