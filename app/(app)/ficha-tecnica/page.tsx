"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChevronDown, Pencil, ShoppingBasket } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/components/AppContext";
import { brl, num, pct } from "@/lib/format";
import { emCadaCanal, tituloCanal, type Canal, type PrecoNoCanal } from "@/lib/canais";
import { calcularCopo, type LinhaItem, type ResultadoCopo } from "@/lib/calculo";
import { perguntarLucro } from "@/lib/lucro";
import {
  carregarCardapio,
  carregarGastoFixo,
  paraFichaCalc,
  type DadosCardapio,
  type FichaRow,
} from "@/lib/cardapio";
import { paraLojaCalc } from "@/lib/restaurante";
import { PageTitulo, Card, Vazio, CampoBusca, normalizar } from "@/components/ui";

/**
 * "A conta completa" — a tela de conferência.
 *
 * É a única do app que mostra CMV em percentual e abre a conta linha a
 * linha. Tudo aqui vem de lib/calculo; a tela só formata.
 */

export default function FichaTecnicaPage() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}

function Carregando() {
  return (
    <>
      <Cabecalho />
      <div className="flex h-32 items-center justify-center text-muted">Carregando…</div>
    </>
  );
}

function Cabecalho() {
  return (
    <PageTitulo
      titulo="A conta completa"
      subtitulo="Onde cada centavo do copo vai. É aqui que você confere o que o app calculou."
    />
  );
}

function Conteudo() {
  const { restaurante, canais, principal } = useApp();
  const params = useSearchParams();
  const copoNaUrl = params.get("copo");

  const [dados, setDados] = useState<DadosCardapio | null>(null);
  const [gastoFixo, setGastoFixo] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [abertaManual, setAbertaManual] = useState<string | null>(null);
  const [mexeu, setMexeu] = useState(false);
  const [busca, setBusca] = useState("");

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

  useEffect(() => {
    void (async () => {
      await carregar();
    })();
  }, [carregar]);

  // Qual card está aberto, derivado: o que o usuário clicou; senão o da
  // URL (vindo do "ver a conta" da tela de copos); senão o primeiro.
  const aberta = useMemo(() => {
    if (mexeu) return abertaManual;
    if (copoNaUrl && dados?.fichas.some((f) => f.id === copoNaUrl)) return copoNaUrl;
    return dados?.fichas[0]?.id ?? null;
  }, [mexeu, abertaManual, copoNaUrl, dados]);

  const { resultados, porCanal } = useMemo(() => {
    const vazio = { resultados: [] as ResultadoCopo[], porCanal: new Map<string, PrecoNoCanal[]>() };
    if (!dados || !restaurante || !principal) return vazio;
    const calcular = (f: FichaRow) => (c: Canal) =>
      calcularCopo(paraFichaCalc(f, dados.insumoPorId), dados.calcPorId, paraLojaCalc(restaurante, gastoFixo, c));
    return {
      resultados: dados.fichas.map((f) => calcular(f)(principal)),
      porCanal: new Map(dados.fichas.map((f) => [f.id, emCadaCanal(canais, calcular(f))])),
    };
  }, [dados, restaurante, gastoFixo, canais, principal]);

  const filtrados = useMemo(() => {
    const q = normalizar(busca);
    return q ? resultados.filter((r) => normalizar(r.nome).includes(q)) : resultados;
  }, [resultados, busca]);

  if (carregando) return <Carregando />;

  if (resultados.length === 0) {
    return (
      <>
        <Cabecalho />
        <Vazio>
          Você ainda não tem copos montados.{" "}
          <Link href="/fichas" className="font-semibold text-brand hover:text-brand-vivid">
            Montar meus copos
          </Link>
          .
        </Vazio>
      </>
    );
  }

  return (
    <>
      <Cabecalho />

      <div className="space-y-3">
        <CampoBusca
          valor={busca}
          onChange={setBusca}
          placeholder="Buscar copo…"
          total={resultados.length}
          mostrando={filtrados.length}
        />

        {filtrados.length === 0 && <Vazio>Nenhum copo encontrado para “{busca}”.</Vazio>}

        {filtrados.map((r) => {
          const expandida = aberta === r.fichaId;
          return (
            <Card key={r.fichaId} className="!p-0 overflow-hidden">
              <button
                onClick={() => {
                  setMexeu(true);
                  setAbertaManual(expandida ? null : r.fichaId);
                }}
                aria-expanded={expandida}
                className="flex w-full items-center gap-3 p-4 text-left hover:bg-line/25"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-bold text-brand-deep">{r.nome}</span>
                  <span className="mt-0.5 block text-xs text-muted">
                    {r.itensBase.length} que sempre {r.itensBase.length === 1 ? "vai" : "vão"}
                    {r.adicionais.length > 0 && (
                      <> · {r.adicionais.length} adicionais grátis</>
                    )}
                  </span>
                </span>

                {r.incompleto ? (
                  <span className="shrink-0 rounded-full bg-warn-soft px-2 py-0.5 text-[11px] font-bold text-warn">
                    conta incompleta
                  </span>
                ) : (
                  <span className="shrink-0 text-right">
                    <span className="block font-extrabold text-brand-deep">
                      {brl(r.custoTotal)}
                    </span>
                    <span className="block text-[11px] text-muted">custo total</span>
                  </span>
                )}

                <ChevronDown
                  size={18}
                  className={`shrink-0 text-muted transition-transform ${
                    expandida ? "rotate-180" : ""
                  }`}
                />
              </button>

              {expandida && (
                <Detalhe
                  r={r}
                  precos={porCanal.get(r.fichaId) ?? []}
                  semPreco={perguntarLucro(r, dados?.fichas.find((f) => f.id === r.fichaId)?.alertas_confirmados)}
                />
              )}
            </Card>
          );
        })}

        <p className="px-1 pt-2 text-xs text-muted">
          O ingrediente que aparece primeiro é o que mais pesa — é nele que vale negociar
          com o fornecedor.
        </p>
      </div>
    </>
  );
}

/* ================================================================== *
 *  Os três blocos da conta
 * ================================================================== */

function Detalhe({ r, precos, semPreco }: { r: ResultadoCopo; precos: PrecoNoCanal[]; semPreco: boolean }) {
  const semItens = r.itensBase.length === 0 && r.adicionais.length === 0;

  if (semItens) {
    return (
      <div className="border-t border-line bg-surface/60 px-4 py-4">
        <p className="text-sm text-muted">
          Este copo ainda não tem ingredientes.{" "}
          <Link href="/fichas" className="font-medium text-brand hover:text-brand-vivid">
            Adicionar agora
          </Link>
          .
        </p>
      </div>
    );
  }

  return (
    <div className="border-t border-line bg-surface/60 px-4 py-4">
      {/* ---- 1. O que sempre vai ---- */}
      {r.itensBase.length > 0 && (
        <>
          <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-brand">
            O que sempre vai
          </h3>
          <ul className="space-y-3">
            {r.itensBase.map((l) => (
              <LinhaDetalhe key={l.insumoId} linha={l} />
            ))}
          </ul>
        </>
      )}

      {/* ---- 2. Adicionais grátis ---- */}
      {r.adicionais.length > 0 && (
        <>
          <h3 className="mb-1 mt-5 text-xs font-bold uppercase tracking-wide text-brand">
            Adicionais grátis
          </h3>
          <p className="mb-3 text-[11px] text-muted">
            {r.adicionaisGratisMax === 0 ? (
              <>
                O limite está em zero, então nenhum entra na conta. Ajuste em{" "}
                <Link href="/fichas" className="font-medium text-brand">
                  Meus copos
                </Link>
                .
              </>
            ) : (
              <>
                O cliente escolhe até {r.adicionaisGratisMax}. Entram na conta{" "}
                {r.adicionaisContados === 1
                  ? "o mais caro"
                  : `os ${r.adicionaisContados} mais caros`}
                , marcados abaixo.
              </>
            )}
          </p>
          <ul className="space-y-3">
            {r.adicionais.map((l) => (
              <LinhaDetalhe key={l.insumoId} linha={l} marcarContado />
            ))}
          </ul>
        </>
      )}

      {/* ---- 3. A soma ---- */}
      <dl className="mt-5 space-y-1.5 border-t border-line pt-3 text-sm">
        <Soma rotulo="Custo dos ingredientes" valor={brl(r.custoIngredientes)} />
        {r.folga > 0 && (
          <Soma
            rotulo={`Folga de ${num(r.folgaPct, 0)} % (sobra, casca, derretimento)`}
            valor={`+ ${brl(r.folga)}`}
          />
        )}
        <Soma rotulo="Custo do copo" valor={brl(r.custoCopo)} destaque />
        <Soma
          rotulo="Sua parte dos gastos fixos"
          valor={r.fixoPorCopo > 0 ? `+ ${brl(r.fixoPorCopo)}` : "não informado"}
          apagado={r.fixoPorCopo === 0}
        />
        <Soma rotulo="Custo total" valor={brl(r.custoTotal)} destaque />
      </dl>

      {r.fixoPorCopo === 0 && (
        <p className="mt-2 text-[11px] text-muted">
          Sem a estimativa de copos por mês, o aluguel e a luz não entram nesta conta.{" "}
          <Link href="/custos-fixos" className="font-medium text-brand">
            Informar em Minha loja
          </Link>
          .
        </p>
      )}

      {r.incompleto ? (
      <div className="mt-4 rounded-lg bg-warn-soft px-3 py-2.5 text-xs text-ink">
        <strong>Conta incompleta.</strong> Um ingrediente deste copo saiu da sua lista, então
        os valores acima estão faltando um pedaço e não há preço sugerido. Edite o copo para
        corrigir.
      </div>
      ) : semPreco ? (
      <div className="mt-4 rounded-lg bg-warn-soft px-3 py-2.5 text-xs text-ink">
        O lucro pedido, {brl(r.metaLucro)}, passa de 2 vezes o custo deste copo. Confirme em{" "}
        <Link href="/dashboard" className="font-semibold text-brand underline">
          Seus preços
        </Link>{" "}
        para ver o preço.
      </div>
      ) : (
      <div className="mt-4 rounded-lg bg-card px-3 py-2.5 text-xs text-muted ring-1 ring-line">
        <ul className="space-y-1.5">
          {precos.map(({ canal, r: x }) => (
            <li key={canal.id}>
              <strong className="text-ink">{tituloCanal(canal.id)}:</strong>{" "}
              {x === null ? (
                <Link href="/custos-fixos" className="font-semibold text-brand underline">
                  digite sua taxa
                </Link>
              ) : (
                <>
                  no preço sugerido de <strong className="text-ink">{brl(x.precoSugerido)}</strong>, o custo do copo é{" "}
                  <strong className="text-ink">{pct(x.cmvPct)}</strong> do preço, e sobram{" "}
                  <strong className="text-ink">{brl(x.sobra)}</strong>
                  {x.taxa > 0 && <> depois da taxa de {num(x.taxa, 1)} %</>}
                  {x.entrega > 0 && <> e de {brl(x.entrega)} da entrega</>}.
                </>
              )}
            </li>
          ))}
        </ul>
      </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <Link
          href="/fichas"
          className="flex items-center gap-1.5 rounded-lg bg-card px-3 py-2 text-sm font-semibold text-brand-deep ring-1 ring-line hover:bg-line/40"
        >
          <Pencil size={14} /> Editar este copo
        </Link>
        <Link
          href="/insumos"
          className="flex items-center gap-1.5 rounded-lg bg-card px-3 py-2 text-sm font-semibold text-brand-deep ring-1 ring-line hover:bg-line/40"
        >
          <ShoppingBasket size={14} /> Atualizar preços
        </Link>
      </div>
    </div>
  );
}

function Soma({
  rotulo,
  valor,
  destaque = false,
  apagado = false,
}: {
  rotulo: string;
  valor: string;
  destaque?: boolean;
  apagado?: boolean;
}) {
  return (
    <div className={`flex items-baseline justify-between gap-3 ${apagado ? "opacity-60" : ""}`}>
      <dt className={destaque ? "font-semibold text-ink" : "text-muted"}>{rotulo}</dt>
      <dd className={destaque ? "font-extrabold text-brand-deep" : "font-medium text-ink"}>
        {valor}
      </dd>
    </div>
  );
}

function LinhaDetalhe({
  linha,
  marcarContado = false,
}: {
  linha: LinhaItem;
  marcarContado?: boolean;
}) {
  if (linha.orfao) {
    return (
      <li className="text-sm text-warn">
        Ingrediente removido do estoque — edite o copo para corrigir.
      </li>
    );
  }

  const fora = marcarContado && !linha.contado;

  return (
    <li className={fora ? "opacity-50" : ""}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <span className="truncate text-sm font-medium text-ink">{linha.nome}</span>
          {marcarContado && linha.contado && (
            <span className="shrink-0 rounded-full bg-warn-soft px-2 py-0.5 text-[10px] font-bold uppercase text-warn">
              na conta
            </span>
          )}
        </span>
        <span className="shrink-0 text-sm font-semibold text-ink">{brl(linha.custo)}</span>
      </div>

      <div className="mt-1 flex items-baseline justify-between gap-3 text-[11px] text-muted">
        <span>
          {num(linha.quantidade, linha.quantidade % 1 === 0 ? 0 : 2)} {linha.unidadeBase}
        </span>
        <span>{pct(linha.pctDoCusto, 0)} do custo</span>
      </div>

      {/* Barra: torna visível, de relance, quem domina o custo do copo. */}
      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-line">
        <div
          className="h-full rounded-full bg-brand/70"
          style={{ width: `${Math.min(100, Math.max(linha.pctDoCusto, 1))}%` }}
        />
      </div>
    </li>
  );
}
