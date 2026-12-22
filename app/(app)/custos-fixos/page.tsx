"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronDown, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/components/AppContext";
import { traduzErroBanco } from "@/lib/erros";
import { brl, parseDecimalBR } from "@/lib/format";
import { calcularCopo, taxaEntrega } from "@/lib/calculo";
import { carregarCardapio, paraFichaCalc, type DadosCardapio } from "@/lib/cardapio";
import { paraLojaCalc, salvarPlataforma } from "@/lib/restaurante";
import { nomeDaPlataforma, type Plataforma } from "@/lib/plataformas";
import { SeletorPlataforma, type CopoReferencia } from "@/components/SeletorPlataforma";
import { PageTitulo, Card, Input, Botao, Dica } from "@/components/ui";
import { ConfirmDialog } from "@/components/ConfirmDialog";

/**
 * Etapa 3 — "Minha loja".
 *
 * Eram um formulário de lançamento de despesas e um campo de faturamento.
 * Viraram três perguntas, porque é o que o app precisa saber para o preço
 * sair certo: quanto o app cobra, quanto a loja gasta por mês e quantos
 * copos saem por mês. Sem a terceira, o aluguel não tem por onde ser
 * rateado — e era justamente isso que acontecia antes: a etapa existia e
 * não entrava em conta nenhuma.
 *
 * A etapa é opcional de propósito. Quem não sabe ainda pula, e o resultado
 * sai dizendo que está sem os gastos fixos.
 */

/** Linha única que a pergunta 2 edita. As outras linhas somam a ela. */
const LINHA_PRINCIPAL = "Gastos da loja";

interface Custo {
  id: string;
  descricao: string;
  valor_mensal: number;
}

export default function CustosFixosPage() {
  const { restaurante, config, recarregarRestaurante, recarregarContadores } = useApp();

  const [custos, setCustos] = useState<Custo[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState<string | null>(null);
  const [detalhando, setDetalhando] = useState(false);
  const [cardapio, setCardapio] = useState<DadosCardapio | null>(null);

  const carregar = useCallback(async () => {
    if (!restaurante) return;
    const { data, error } = await supabase
      .from("custos_fixos")
      .select("id, descricao, valor_mensal")
      .eq("restaurante_id", restaurante.id)
      .order("descricao");
    if (error) setErro(traduzErroBanco(error, "carregar seus gastos"));
    setCustos((data as Custo[]) ?? []);
    setCarregando(false);
  }, [restaurante]);

  // O cardápio só serve para o seletor de app mostrar "seu copo sairia a
  // R$ X" em cada plano. Se falhar, os planos aparecem sem esse preço.
  useEffect(() => {
    if (!restaurante) return;
    void carregarCardapio(supabase, restaurante.id)
      .then(setCardapio)
      .catch((e) => console.warn("[minha loja] cardápio para o seletor:", e));
  }, [restaurante]);

  useEffect(() => {
    void (async () => {
      await carregar();
    })();
  }, [carregar]);

  const principal = useMemo(
    () => custos.find((c) => c.descricao === LINHA_PRINCIPAL) ?? null,
    [custos]
  );

  /** Gastos lançados um a um, fora da linha principal. Somam ao total. */
  const outras = useMemo(
    () => custos.filter((c) => c.descricao !== LINHA_PRINCIPAL),
    [custos]
  );
  const somaOutras = outras.reduce((a, c) => a + (Number(c.valor_mensal) || 0), 0);
  const gastoTotal = (Number(principal?.valor_mensal) || 0) + somaOutras;

  const coposMes = restaurante?.copos_mes ?? null;

  /** Copo principal na conta do motor; a taxa não mexe no custoTotal. */
  const copoReferencia = useMemo<CopoReferencia | null>(() => {
    if (!cardapio || !restaurante) return null;
    const loja = paraLojaCalc(restaurante, gastoTotal);
    const resultados = cardapio.fichas
      .map((f) => calcularCopo(paraFichaCalc(f, cardapio.insumoPorId), cardapio.calcPorId, loja))
      .filter((r) => r.custoIngredientes > 0);
    const r =
      resultados.find((x) => x.fichaId === restaurante.copo_principal) ?? resultados[0];
    return r ? { nome: r.nome, custoTotal: r.custoTotal, metaLucro: r.metaLucro } : null;
  }, [cardapio, restaurante, gastoTotal]);
  const fixoPorCopo = coposMes && coposMes > 0 ? gastoTotal / coposMes : null;

  /* ---------------------------- ações ------------------------------- */

  async function gravarRestaurante(campos: Record<string, unknown>, chave: string) {
    if (!restaurante) return false;
    setErro(null);
    setSalvando(chave);
    const { error } = await supabase
      .from("restaurantes")
      .update(campos)
      .eq("id", restaurante.id);
    setSalvando(null);
    if (error) {
      console.error("[minha loja] gravar:", error);
      setErro(traduzErroBanco(error, "salvar"));
      return false;
    }
    await recarregarRestaurante();
    return true;
  }

  async function salvarGasto(valor: number) {
    if (!restaurante) return false;
    setErro(null);
    setSalvando("gasto");
    const resp = principal
      ? await supabase
          .from("custos_fixos")
          .update({ valor_mensal: valor })
          .eq("id", principal.id)
      : await supabase.from("custos_fixos").insert({
          restaurante_id: restaurante.id,
          descricao: LINHA_PRINCIPAL,
          valor_mensal: valor,
        });
    setSalvando(null);
    if (resp.error) {
      console.error("[minha loja] gasto:", resp.error);
      setErro(traduzErroBanco(resp.error, "salvar o gasto do mês"));
      return false;
    }
    await carregar();
    await recarregarContadores();
    return true;
  }

  if (!restaurante || carregando) {
    return (
      <>
        <Cabecalho />
        <div className="flex h-32 items-center justify-center text-muted">Carregando…</div>
      </>
    );
  }

  return (
    <>
      <Cabecalho />

      {erro && (
        <p className="mb-4 rounded-lg border border-loss/30 bg-loss-soft px-4 py-3 text-sm font-medium text-loss">
          {erro}
        </p>
      )}

      <div className="space-y-4">
        {/* ============ 1. Em qual app você vende ============ */}
        <Card>
          <h2 className="flex items-center text-sm font-bold text-ink">
            Em qual app você vende?
            <Dica>
              Cada app e cada plano ficam com uma parte diferente de cada venda. Olhe os
              planos, veja quanto o seu copo sairia em cada um e só então escolha. Os
              valores são a tabela pública de cada app — confira o seu contrato.
            </Dica>
          </h2>

          <SeletorPlataforma
            key={`${restaurante.plataforma}-${restaurante.plano_plataforma}-${restaurante.taxa_plataforma}-${restaurante.modelo_entrega}`}
            plataformas={config.plataformas}
            plataformaAtual={restaurante.plataforma}
            planoAtual={restaurante.plano_plataforma}
            taxaAtual={taxaEntrega(paraLojaCalc(restaurante, 0))}
            copo={copoReferencia}
            ocupado={salvando === "entrega"}
            onUsar={async (plataforma, plano, taxa) => {
              setErro(null);
              setSalvando("entrega");
              const e = await salvarPlataforma(restaurante.id, plataforma, plano, taxa);
              setSalvando(null);
              if (e) {
                console.error("[minha loja] plataforma:", e);
                setErro(traduzErroBanco(e, "salvar o app"));
                return false;
              }
              await recarregarRestaurante();
              return true;
            }}
          />

          <MensalidadeAviso
            plataformas={config.plataformas}
            plataforma={restaurante.plataforma}
            plano={restaurante.plano_plataforma}
          />
        </Card>

        {/* ============ 2. Quanto gasta por mês ============ */}
        <Card>
          <h2 className="flex items-center text-sm font-bold text-ink">
            Quanto você gasta por mês com a loja?
            <Dica>
              O que você paga mesmo sem vender nada. A gente divide pelo número de copos
              para saber quanto pesa em cada um.
            </Dica>
          </h2>
          <p className="mt-1 text-xs text-muted">
            Aluguel, luz, internet, ajudante. Se é em casa, pode ser R$ 0.
          </p>

          <CampoNumero
            key={`gasto-${principal?.id ?? "novo"}-${principal?.valor_mensal ?? ""}`}
            inicial={principal ? Number(principal.valor_mensal) : null}
            prefixo="R$"
            placeholder="Ex: 800,00"
            rotuloAria="Gasto mensal da loja"
            ocupado={salvando === "gasto"}
            onSalvar={salvarGasto}
          />

          {somaOutras > 0 && (
            <p className="mt-2 text-xs text-muted">
              Mais <strong>{brl(somaOutras)}</strong> em{" "}
              {outras.length === 1 ? "1 gasto lançado" : `${outras.length} gastos lançados`}{" "}
              separadamente. Total: <strong>{brl(gastoTotal)}</strong>.
            </p>
          )}

          <button
            onClick={() => setDetalhando((v) => !v)}
            aria-expanded={detalhando}
            className="mt-3 flex items-center gap-1 text-xs font-semibold text-brand hover:text-brand-vivid"
          >
            Detalhar gastos
            <ChevronDown
              size={14}
              className={`transition-transform ${detalhando ? "rotate-180" : ""}`}
            />
          </button>

          {detalhando && (
            <ListaDetalhada
              custos={outras}
              restauranteId={restaurante.id}
              onMudou={async () => {
                await carregar();
                await recarregarContadores();
              }}
              onErro={setErro}
            />
          )}
        </Card>

        {/* ============ 3. Quantos copos por mês ============ */}
        <Card>
          <h2 className="text-sm font-bold text-ink">Quantos copos você vende por mês?</h2>
          <p className="mt-1 text-xs text-muted">Uma estimativa já ajuda.</p>

          <CampoNumero
            key={`copos-${restaurante.copos_mes ?? ""}`}
            inicial={restaurante.copos_mes}
            sufixo="copos"
            placeholder="Ex: 400"
            inteiro
            rotuloAria="Copos vendidos por mês"
            ocupado={salvando === "copos"}
            onSalvar={(v) =>
              gravarRestaurante({ copos_mes: v > 0 ? Math.trunc(v) : null }, "copos")
            }
          />

          <div className="mt-4 rounded-xl bg-surface px-4 py-3 ring-1 ring-line">
            {fixoPorCopo === null ? (
              <p className="text-sm text-muted">
                Preencha os dois pra ver quanto pesa em cada copo.
              </p>
            ) : (
              <p className="text-sm text-ink">
                Isso dá <strong className="text-brand-deep">{brl(fixoPorCopo)}</strong> de
                custo fixo em cada copo.
              </p>
            )}
          </div>
        </Card>
      </div>

      <Link
        href="/dashboard"
        className="mt-8 flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-5 py-4 text-base font-bold text-white transition-colors hover:bg-brand-vivid"
      >
        Ver meu resultado <ArrowRight size={18} />
      </Link>

      <div className="mt-3 text-center">
        <Link href="/dashboard" className="text-sm text-muted underline hover:text-ink">
          Não sei ainda — pular esta etapa
        </Link>
        <p className="mt-1 text-xs text-muted">
          O resultado sai sem os gastos fixos, e você pode voltar quando quiser.
        </p>
      </div>
    </>
  );
}

function Cabecalho() {
  return (
    <PageTitulo
      etapa="Etapa 3 de 4"
      titulo="Minha loja"
      subtitulo="Três perguntas e pronto. Chute se não souber — dá pra ajustar depois."
    />
  );
}

/* ================================================================== *
 *  1. Lembrete da mensalidade do plano
 * ================================================================== */

/**
 * A mensalidade é valor fixo por mês, não porcentagem — então não entra
 * na taxa. Ela pesa no preço do jeito certo se o dono somar aos gastos.
 */
function MensalidadeAviso({
  plataformas,
  plataforma,
  plano,
}: {
  plataformas: Plataforma[];
  plataforma: string | null;
  plano: string | null;
}) {
  const p = plataformas
    .find((x) => x.id === plataforma)
    ?.planos.find((x) => x.id === plano);
  if (!p?.mensalidade) return null;
  return (
    <p className="mt-3 text-xs text-muted">
      O {nomeDaPlataforma(plataformas, plataforma)} cobra mensalidade de{" "}
      <strong className="text-ink">{brl(p.mensalidade)}</strong> nesse plano. Se ela vale para
      a sua loja, some no gasto do mês aqui embaixo.
    </p>
  );
}

/* ================================================================== *
 *  Campo numérico que salva ao sair do campo
 * ================================================================== */

function CampoNumero({
  inicial,
  prefixo,
  sufixo,
  placeholder,
  inteiro = false,
  rotuloAria,
  ocupado,
  onSalvar,
}: {
  inicial: number | null;
  prefixo?: string;
  sufixo?: string;
  placeholder: string;
  inteiro?: boolean;
  rotuloAria: string;
  ocupado: boolean;
  onSalvar: (valor: number) => Promise<boolean>;
}) {
  const [valor, setValor] = useState(() =>
    inicial === null || inicial === undefined ? "" : String(inicial).replace(".", ",")
  );

  async function salvar() {
    const texto = valor.trim();
    // Campo apagado = "não informado", que é diferente de zero.
    if (texto === "") {
      if (inicial !== null) await onSalvar(0);
      return;
    }
    const n = parseDecimalBR(texto);
    if (Number.isNaN(n) || n < 0) {
      setValor(inicial === null ? "" : String(inicial).replace(".", ","));
      return;
    }
    const final = inteiro ? Math.trunc(n) : n;
    if (inicial !== null && Math.abs(final - inicial) < 0.005) return;
    await onSalvar(final);
  }

  return (
    <div className="mt-3 flex items-center gap-2">
      {prefixo && <span className="text-sm font-semibold text-muted">{prefixo}</span>}
      <Input
        inputMode={inteiro ? "numeric" : "decimal"}
        className="w-36"
        value={valor}
        disabled={ocupado}
        placeholder={placeholder}
        aria-label={rotuloAria}
        onChange={(e) => setValor(e.target.value)}
        onBlur={() => void salvar()}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        }}
      />
      {sufixo && <span className="text-sm text-muted">{sufixo}</span>}
      {ocupado && <span className="text-xs text-muted">salvando…</span>}
    </div>
  );
}

/* ================================================================== *
 *  Lista detalhada (escondida atrás de "Detalhar gastos")
 * ================================================================== */

function ListaDetalhada({
  custos,
  restauranteId,
  onMudou,
  onErro,
}: {
  custos: Custo[];
  restauranteId: string;
  onMudou: () => Promise<void>;
  onErro: (m: string | null) => void;
}) {
  const [descricao, setDescricao] = useState("");
  const [valor, setValor] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [excluir, setExcluir] = useState<Custo | null>(null);

  async function adicionar(e: React.FormEvent) {
    e.preventDefault();
    onErro(null);
    const v = parseDecimalBR(valor);
    if (!descricao.trim()) return onErro("Descreva o gasto (ex: aluguel).");
    if (Number.isNaN(v) || v < 0) return onErro("Valor inválido.");

    setSalvando(true);
    const { error } = await supabase.from("custos_fixos").insert({
      restaurante_id: restauranteId,
      descricao: descricao.trim(),
      valor_mensal: v,
    });
    setSalvando(false);
    if (error) {
      onErro(traduzErroBanco(error, "adicionar o gasto"));
      return;
    }
    setDescricao("");
    setValor("");
    await onMudou();
  }

  async function confirmarExcluir() {
    if (!excluir) return;
    const alvo = excluir;
    setExcluir(null);
    const { error } = await supabase.from("custos_fixos").delete().eq("id", alvo.id);
    if (error) onErro(traduzErroBanco(error, "excluir o gasto"));
    await onMudou();
  }

  return (
    <div className="mt-3 rounded-xl border border-line bg-surface p-3">
      <p className="mb-3 text-xs text-muted">
        Opcional. Serve para você lembrar de onde vem o total — a soma é a mesma.
      </p>

      {custos.length > 0 && (
        <ul className="mb-3 divide-y divide-line">
          {custos.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0 flex-1 truncate text-sm text-ink">{c.descricao}</span>
              <span className="text-sm font-semibold text-ink">{brl(c.valor_mensal)}</span>
              <button
                onClick={() => setExcluir(c)}
                aria-label={`Excluir ${c.descricao}`}
                className="rounded-lg p-1.5 text-muted hover:bg-loss-soft hover:text-loss"
              >
                <Trash2 size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={adicionar} className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
        <Input
          value={descricao}
          onChange={(e) => setDescricao(e.target.value)}
          placeholder="Ex: Aluguel"
          aria-label="Descrição do gasto"
        />
        <Input
          inputMode="decimal"
          className="w-28"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          placeholder="R$"
          aria-label="Valor mensal"
        />
        <Botao type="submit" disabled={salvando}>
          {salvando ? "…" : <Plus size={15} />}
        </Botao>
      </form>

      <ConfirmDialog
        aberto={excluir !== null}
        titulo="Excluir este gasto?"
        mensagem={`"${excluir?.descricao}" sai da soma dos gastos do mês.`}
        onConfirmar={confirmarExcluir}
        onCancelar={() => setExcluir(null)}
      />
    </div>
  );
}
