"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, Pencil, TriangleAlert } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/components/AppContext";
import { traduzErroBanco } from "@/lib/erros";
import { brl, num, parseDecimalBR, pct } from "@/lib/format";
import {
  calcularCopo,
  resumoMeta,
  simularDesconto,
  type ResultadoCopo,
  type Situacao,
} from "@/lib/calculo";
import {
  carregarCardapio,
  carregarGastoFixo,
  paraFichaCalc,
  type DadosCardapio,
} from "@/lib/cardapio";
import { paraLojaCalc } from "@/lib/restaurante";
import { acharPlano, nomeDaPlataforma } from "@/lib/plataformas";
import { carregarTemplates, ehPrecoDeExemplo, precosDeExemplo } from "@/lib/templates";
import { PageTitulo, Card, Input, Vazio, Dica } from "@/components/ui";
import { LevarOsPrecos } from "@/components/LevarOsPrecos";

/**
 * Etapa 4 — "Seu preço no <app>" (iFood, 99Food, Keeta — o que a loja escolheu).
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
  const {
    restaurante,
    config,
    contadores,
    carregando: carregandoApp,
    recarregarRestaurante,
  } = useApp();
  const nomeApp = nomeDaPlataforma(config.plataformas, restaurante?.plataforma);
  const planoApp = acharPlano(
    config.plataformas,
    restaurante?.plataforma,
    restaurante?.plano_plataforma
  );
  const router = useRouter();

  const [dados, setDados] = useState<DadosCardapio | null>(null);
  const [gastoFixo, setGastoFixo] = useState(0);
  const [exemplos, setExemplos] = useState<Map<string, number>>(new Map());
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [abrirConta, setAbrirConta] = useState(false);
  const [desconto, setDesconto] = useState(DESCONTO_PADRAO);
  const [editandoMeta, setEditandoMeta] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    if (!restaurante) return;
    const [d, g, t] = await Promise.all([
      carregarCardapio(supabase, restaurante.id),
      carregarGastoFixo(supabase, restaurante.id),
      carregarTemplates(supabase),
    ]);
    setDados(d);
    setGastoFixo(g);
    setExemplos(precosDeExemplo(t));
    setCarregando(false);
  }, [restaurante]);

  // Conta recém-criada: não há copo nem ingrediente, então esta tela só
  // teria um vazio a oferecer. Manda para onde o cardápio padrão espera.
  // Vale uma vez: no instante em que existe qualquer ingrediente, para.
  useEffect(() => {
    if (!carregandoApp && contadores.insumos === 0 && contadores.fichas === 0) {
      router.replace("/insumos");
    }
  }, [carregandoApp, contadores.insumos, contadores.fichas, router]);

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

  const resultados = useMemo<ResultadoCopo[]>(() => {
    if (!dados || !restaurante) return [];
    const loja = paraLojaCalc(restaurante, gastoFixo);
    return dados.fichas
      .map((f) => calcularCopo(paraFichaCalc(f, dados.insumoPorId), dados.calcPorId, loja))
      // Copo sem ingrediente nenhum não tem preço a sugerir.
      .filter((r) => r.custoIngredientes > 0);
  }, [dados, restaurante, gastoFixo]);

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

  const meta = useMemo(
    () => resumoMeta(resultados, restaurante?.meta_mensal ?? null),
    [resultados, restaurante?.meta_mensal]
  );

  const temPrecoDeExemplo = useMemo(() => {
    if (!dados || exemplos.size === 0) return false;
    return dados.insumos.some((i) => ehPrecoDeExemplo(i.nome, i.preco_pago, exemplos));
  }, [dados, exemplos]);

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

  /* --------------------------- render ------------------------------- */

  if (carregando) {
    return (
      <>
        <Cabecalho nomeApp={nomeApp} />
        <div className="flex h-32 items-center justify-center text-muted">Carregando…</div>
      </>
    );
  }

  if (!restaurante) return null;

  if (resultados.length === 0) {
    return (
      <>
        <Cabecalho nomeApp={nomeApp} />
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
      <Cabecalho nomeApp={nomeApp} />
      {erro && <Erro msg={erro} />}

      <div className="space-y-4">
        {/* ============ 1. Meta de lucro por copo ============ */}
        <Card>
          <label className="flex flex-wrap items-center gap-2">
            <span className="flex items-center text-sm font-semibold text-ink">
              Quero ganhar por copo
              <Dica>
                Quanto você quer que sobre no seu bolso em cada venda, depois de pagar o
                copo, a taxa do app e a sua parte do aluguel.
              </Dica>
            </span>
            <span className="flex items-center gap-1">
              <span className="text-sm font-semibold text-muted">R$</span>
              <CampoMeta
                key={`loja-${restaurante.meta_lucro}`}
                inicial={restaurante.meta_lucro}
                onSalvar={(v) => gravar({ meta_lucro: v }, "salvar a meta por copo")}
              />
            </span>
          </label>
        </Card>

        {/* ============ 2. Cartão principal ============ */}
        {principal && (
          <div className="overflow-hidden rounded-2xl bg-brand-deep text-white">
            <div className="p-5">
              <p className="text-xs uppercase tracking-wide text-white/70">
                {principal.nome}
              </p>
              <p className="mt-1 text-3xl font-extrabold leading-tight sm:text-4xl">
                Coloque a {brl(principal.precoSugerido)} no {nomeApp}.
              </p>
              <p className="mt-3 text-sm leading-relaxed text-white/85">
                Depois da taxa do app, do custo do copo
                {!semGastoFixo && <> e da sua parte dos gastos fixos</>}, sobram{" "}
                <strong className="text-accent">{brl(principal.sobra)}</strong> pra você em
                cada venda.
              </p>

              {semGastoFixo && (
                <p className="mt-2 text-xs text-white/60">
                  Esta conta está sem os gastos fixos.{" "}
                  <Link href="/custos-fixos" className="underline">
                    Informar aluguel e copos por mês
                  </Link>
                  .
                </p>
              )}

              <p className="mt-2 text-xs text-white/60">
                Vendendo no {nomeApp}
                {planoApp ? ` · ${planoApp.nome}` : ""} · o app fica com{" "}
                {num(principal.taxa, 1)} % de cada venda.{" "}
                <Link href="/custos-fixos" className="underline">
                  Trocar de app ou plano
                </Link>
              </p>

              <ComparaPrecoAtual r={principal} />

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
                    className="flex min-w-0 flex-1 items-center justify-between gap-3 rounded-lg px-1 py-2 text-left hover:bg-line/30"
                  >
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">
                      {r.nome}
                      {r.metaPropria && (
                        <span className="ml-2 text-[10px] font-semibold uppercase text-muted">
                          meta {brl(r.metaLucro)}
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-sm font-bold text-brand-deep">
                        {brl(r.precoSugerido)}
                      </span>
                      <span className="block text-[11px] text-profit">
                        sobra {brl(r.sobra)}
                      </span>
                    </span>
                  </button>
                  <button
                    onClick={() =>
                      setEditandoMeta(editandoMeta === r.fichaId ? null : r.fichaId)
                    }
                    aria-label={`Definir uma meta só para ${r.nome}`}
                    className="shrink-0 rounded-lg p-2 text-muted hover:bg-line/60 hover:text-brand"
                  >
                    <Pencil size={14} />
                  </button>
                </li>
              ))}
            </ul>

            {editandoMeta && (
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
                  ? "Com os preços de agora nenhum copo sobra dinheiro, então não há conta a fazer. Revise os custos."
                  : "Diga quanto quer tirar por mês e a gente calcula quantos copos."}
              </p>
            ) : (
              <p className="text-sm text-ink">
                Com esses preços, você precisa vender{" "}
                <strong className="text-brand-deep">
                  {meta.coposNecessarios} copos no mês
                </strong>{" "}
                — uns <strong className="text-brand-deep">{meta.coposPorDia} por dia</strong>.
              </p>
            )}
          </div>
        </Card>

        {/* ============ 5. Simulador de desconto ============ */}
        {principal && (
          <Card>
            <h2 className="text-sm font-bold text-ink">E se eu der desconto no {nomeApp}?</h2>
            <SimuladorDesconto
              r={principal}
              desconto={desconto}
              onDesconto={setDesconto}
            />
          </Card>
        )}

        {/* ============ 6. Levar os preços ============ */}
        <LevarOsPrecos
          resultados={resultados}
          nomeLoja={restaurante.nome_loja || restaurante.nome}
          metaLucro={restaurante.meta_lucro}
          taxa={principal?.taxa ?? 0}
          nomeApp={nomeApp}
        />

        {/* ============ 7. Aviso de preço de exemplo ============ */}
        {temPrecoDeExemplo && (
          <div className="flex items-start gap-3 rounded-2xl border border-warn/30 bg-warn-soft p-4">
            <TriangleAlert size={18} className="mt-0.5 shrink-0 text-warn" />
            <p className="text-sm text-ink">
              Alguns preços ainda são de exemplo. Troque pelos da sua última compra em{" "}
              <Link href="/insumos" className="font-semibold text-brand underline">
                O que você compra
              </Link>{" "}
              para o resultado ficar certo.
            </p>
          </div>
        )}
      </div>
    </>
  );
}

function Cabecalho({ nomeApp }: { nomeApp: string }) {
  return (
    <PageTitulo
      etapa="Etapa 4 de 4"
      titulo={`Seu preço no ${nomeApp}`}
      subtitulo="O número para digitar no cardápio, já descontada a taxa do app."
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
 *  Comparação com o preço cobrado hoje
 * ================================================================== */

function ComparaPrecoAtual({ r }: { r: ResultadoCopo }) {
  if (r.precoVenda === null || r.diferencaDoSugerido === null) return null;

  const abaixo = r.diferencaDoSugerido < -0.005;

  return (
    <p
      className={`mt-3 inline-block rounded-lg px-3 py-2 text-xs font-semibold ${
        abaixo ? "bg-warn text-white" : "bg-profit text-white"
      }`}
    >
      {abaixo ? (
        <>
          Hoje você vende a {brl(r.precoVenda)} — está{" "}
          {brl(Math.abs(r.diferencaDoSugerido))} abaixo.
        </>
      ) : (
        <>Seu preço atual já cobre a meta.</>
      )}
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
        <Linha rotulo={`Taxa do app (${num(r.taxa, 1)} %)`} valor={brl(r.precoSugerido - r.precoSugerido * r.fator)} />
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
          aria-label="Desconto no app, em porcentagem"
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
    const n = parseDecimalBR(texto);
    if (Number.isNaN(n) || n < 0) {
      setValor(inicial === null ? "" : String(inicial).replace(".", ","));
      return;
    }
    if (inicial !== null && Math.abs(n - inicial) < 0.005) return;
    setSalvando(true);
    await onSalvar(n);
    setSalvando(false);
  }

  return (
    <Input
      inputMode="decimal"
      className="w-24 font-semibold"
      value={valor}
      disabled={salvando}
      placeholder={placeholder}
      onChange={(e) => setValor(e.target.value)}
      onBlur={() => void salvar()}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
      }}
    />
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

  return (
    <div className="mt-3 rounded-xl border border-brand/30 bg-surface p-3">
      <p className="text-xs font-semibold text-ink">Meta só para {r.nome}</p>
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
          onChange={(e) => setValor(e.target.value)}
          aria-label={`Meta de lucro do ${r.nome}`}
        />
        <button
          onClick={() => {
            const n = parseDecimalBR(valor);
            if (!Number.isNaN(n) && n >= 0) void onSalvar(n);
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
            usar a meta da loja
          </button>
        )}
        <button
          onClick={onCancelar}
          className="text-xs font-medium text-muted underline hover:text-ink"
        >
          cancelar
        </button>
      </div>
    </div>
  );
}
