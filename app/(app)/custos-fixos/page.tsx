"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Bike, ChevronDown, Plus, Smartphone, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/components/AppContext";
import { traduzErroBanco } from "@/lib/erros";
import { brl } from "@/lib/format";
import { lerNumeroBR, numeroParaCampo, type LeituraNumero } from "@/lib/numero";
import { AvisoNumero } from "@/components/AvisoNumero";

type FalhaNumero = Extract<LeituraNumero, { ok: false }>;
import { taxaEntrega, type ModeloEntrega } from "@/lib/calculo";
import { paraLojaCalc } from "@/lib/restaurante";
import {
  PLATAFORMAS,
  plataformaPorId,
  textoTaxa,
  type PlataformaId,
  type TaxasPlataformas,
} from "@/lib/plataformas";
import { PageTitulo, Card, Rotulo, Input, Botao, Dica } from "@/components/ui";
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
  const { restaurante, recarregarRestaurante, recarregarContadores, config } = useApp();

  const [custos, setCustos] = useState<Custo[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState<string | null>(null);
  const [detalhando, setDetalhando] = useState(false);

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
        {/* ============ 1. Como você entrega ============ */}
        <Card tour="loja-entrega">
          <h2 className="flex items-center text-sm font-bold text-ink">
            Em qual app você vende?
            <Dica>
              Quanto o app fica de cada venda: a comissão mais a taxa do pagamento feito pelo
              app. Os números são de referência; se o seu contrato for diferente, digite a sua
              taxa.
            </Dica>
          </h2>
          <p className="mt-1 text-xs text-muted">
            Vende em mais de um? Escolha o que mais vende — o preço sugerido é para ele.
          </p>

          <SeletorEntrega
            key={`${restaurante.plataforma}-${restaurante.modelo_entrega}-${restaurante.taxa_entrega}`}
            plataforma={restaurante.plataforma}
            modelo={restaurante.modelo_entrega}
            taxaEntrega={restaurante.taxa_entrega}
            taxaAtual={taxaEntrega(paraLojaCalc(restaurante, 0))}
            taxas={config.taxasPlataformas}
            ocupado={salvando === "entrega"}
            onSalvar={(campos) => gravarRestaurante(campos, "entrega")}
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
                {gastoTotal > 0
                  ? `Seus ${brl(gastoTotal)} de gastos ainda estão fora do preço. Diga quantos copos vende para eles entrarem.`
                  : "Preencha os dois pra ver quanto pesa em cada copo."}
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
 *  1. App de delivery: o app, o plano e a taxa do contrato
 * ================================================================== */

function SeletorEntrega({
  plataforma,
  modelo,
  taxaEntrega: taxaGravada,
  taxaAtual,
  taxas,
  ocupado,
  onSalvar,
}: {
  plataforma: PlataformaId | null;
  modelo: ModeloEntrega;
  taxaEntrega: number | null;
  /** A taxa que a conta usa hoje (inclusive a regra antiga). */
  taxaAtual: number;
  taxas: TaxasPlataformas;
  ocupado: boolean;
  onSalvar: (campos: Record<string, unknown>) => Promise<boolean>;
}) {
  // Inicializadores preguiçosos + `key` no pai: ao recarregar o
  // restaurante o componente remonta com o valor novo, sem efeito algum.
  const [app, setApp] = useState<PlataformaId | null>(() => plataforma);
  const [escolha, setEscolha] = useState<ModeloEntrega>(() => modelo);
  const [taxa, setTaxa] = useState(() =>
    taxaGravada !== null ? String(taxaGravada).replace(".", ",") : ""
  );
  const [aviso, setAviso] = useState<string | null>(null);
  const [falhaTaxa, setFalhaTaxa] = useState<FalhaNumero | null>(null);

  async function aplicar(id: PlataformaId, m: ModeloEntrega) {
    setApp(id);
    setEscolha(m);
    setAviso(null);
    const ref = taxas[id][m];
    setTaxa(ref !== null ? String(ref).replace(".", ",") : "");
    await onSalvar({ plataforma: id, modelo_entrega: m, taxa_entrega: ref });
  }

  async function salvarTaxa(escolhida?: number) {
    if (!app) return;
    if (escolhida === undefined && taxa.trim() === "") return;
    let t = escolhida;
    if (t === undefined) {
      const r = lerNumeroBR(taxa);
      if (!r.ok) {
        setFalhaTaxa(r);
        return;
      }
      t = r.valor;
    }
    setFalhaTaxa(null);
    if (t > 60) {
      setAviso("Digite uma taxa entre 0 e 60 %.");
      return;
    }
    setAviso(null);
    await onSalvar({ plataforma: app, modelo_entrega: escolha, taxa_entrega: t });
  }

  const info = app ? plataformaPorId(app) : null;
  const plano = info?.planos.find((p) => p.modelo === escolha) ?? null;
  // "Não divulgada": o app escolhido não tem taxa de referência neste plano
  // e o lojista ainda não digitou a dele.
  const semTaxa = app !== null && taxas[app][escolha] === null && taxaGravada === null;

  return (
    <div className="mt-3">
      {/* O app */}
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="App de delivery">
        {PLATAFORMAS.map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={app === p.id}
            disabled={ocupado}
            onClick={() => void aplicar(p.id, escolha)}
            className={`rounded-full px-4 py-2 text-sm font-bold transition-colors disabled:opacity-60 ${
              app === p.id
                ? "bg-brand text-white"
                : "bg-card text-ink ring-1 ring-line hover:ring-brand/40"
            }`}
          >
            {p.nome}
          </button>
        ))}
      </div>

      {!app && (
        <p className="mt-3 rounded-lg bg-surface px-3 py-2 text-xs text-muted ring-1 ring-line">
          Hoje a conta usa {textoTaxa(taxaAtual)} de taxa. Escolha o seu app e o plano para usar a
          taxa dele.
        </p>
      )}

      {/* O plano */}
      {info && (
        <>
          <p className="mb-2 mt-4 text-xs font-semibold text-ink">Qual é o seu plano?</p>
          <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label={`Plano no ${info.nome}`}>
            {info.planos.map((p) => {
              const ref = taxas[info.id][p.modelo];
              return (
                <CardEscolha
                  key={p.modelo}
                  ativo={escolha === p.modelo}
                  icone={p.modelo === "propria" ? <Bike size={18} /> : <Smartphone size={18} />}
                  titulo={p.nome}
                  detalhe={`${p.quemEntrega} · ${ref !== null ? `cerca de ${textoTaxa(ref)}` : "você digita a taxa"}`}
                  onClick={() => void aplicar(info.id, p.modelo)}
                  ocupado={ocupado}
                />
              );
            })}
          </div>

          {/* A taxa usada na conta */}
          <div
            className={`mt-4 rounded-xl p-3 ring-1 ${
              semTaxa ? "bg-warn-soft ring-warn/30" : "bg-surface ring-line"
            }`}
          >
            <label className="flex flex-wrap items-end gap-3">
              <span>
                <Rotulo ajuda="Entre 0 e 60">Taxa usada na conta (%)</Rotulo>
                <Input
                  inputMode="decimal"
                  className="w-28"
                  value={taxa}
                  placeholder={semTaxa ? "digite" : undefined}
                  onChange={(e) => setTaxa(e.target.value)}
                  onBlur={() => void salvarTaxa()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                  }}
                />
              </span>
              {plano && !semTaxa && <span className="pb-2 text-xs text-muted">{plano.composicao}</span>}
            </label>
            {semTaxa && (
              <p className="mt-2 text-xs font-medium text-ink">
                {info.nome} não divulga a comissão. Digite a do seu contrato somada aos 3,2 % do
                pagamento pelo app. Até lá, a conta usa {textoTaxa(taxaAtual)}.
              </p>
            )}
            {!semTaxa && (
              <p className="mt-2 text-[11px] text-muted">
                Número de referência. Se o seu contrato for diferente, troque aqui.
              </p>
            )}
            {plano?.aviso && <p className="mt-1 text-[11px] text-muted">{plano.aviso}</p>}
            {aviso && <p className="mt-1 text-xs font-medium text-loss">{aviso}</p>}
            <AvisoNumero
              falha={falhaTaxa}
              onEscolher={(v) => {
                setTaxa(numeroParaCampo(v));
                void salvarTaxa(v);
              }}
            />
          </div>
        </>
      )}
    </div>
  );
}

function CardEscolha({
  ativo,
  icone,
  titulo,
  detalhe,
  onClick,
  ocupado,
}: {
  ativo: boolean;
  icone: React.ReactNode;
  titulo: string;
  detalhe: string;
  onClick: () => void;
  ocupado: boolean;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={ativo}
      disabled={ocupado}
      onClick={onClick}
      className={`rounded-xl border p-4 text-left transition-colors disabled:opacity-60 ${
        ativo
          ? "border-brand bg-brand/5 ring-1 ring-brand"
          : "border-line bg-card hover:border-brand/40"
      }`}
    >
      <span
        className={`flex h-8 w-8 items-center justify-center rounded-lg ${
          ativo ? "bg-brand text-white" : "bg-line text-muted"
        }`}
      >
        {icone}
      </span>
      <span className="mt-2 block text-sm font-bold text-ink">{titulo}</span>
      <span className="mt-0.5 block text-xs text-muted">{detalhe}</span>
    </button>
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
  const [falha, setFalha] = useState<FalhaNumero | null>(null);

  async function salvar() {
    const texto = valor.trim();
    // Campo apagado = "não informado", que é diferente de zero.
    if (texto === "") {
      if (inicial !== null) await onSalvar(0);
      return;
    }
    const r = lerNumeroBR(texto);
    if (!r.ok) {
      setFalha(r);
      return;
    }
    await gravar(r.valor);
  }

  async function gravar(n: number) {
    setFalha(null);
    const final = inteiro ? Math.trunc(n) : n;
    if (inicial !== null && Math.abs(final - inicial) < 0.005) return;
    await onSalvar(final);
  }

  return (
    <div className="mt-3">
    <div className="flex items-center gap-2">
      {prefixo && <span className="text-sm font-semibold text-muted">{prefixo}</span>}
      <Input
        inputMode={inteiro ? "numeric" : "decimal"}
        className="w-36"
        value={valor}
        disabled={ocupado}
        placeholder={placeholder}
        aria-label={rotuloAria}
        onChange={(e) => {
          setValor(e.target.value);
          setFalha(null);
        }}
        onBlur={() => void salvar()}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        }}
      />
      {sufixo && <span className="text-sm text-muted">{sufixo}</span>}
      {ocupado && <span className="text-xs text-muted">salvando…</span>}
    </div>
    <AvisoNumero
      falha={falha}
      onEscolher={(v) => {
        setValor(numeroParaCampo(v));
        void gravar(v);
      }}
    />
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
    if (!descricao.trim()) return onErro("Descreva o gasto (ex: aluguel).");
    const r = lerNumeroBR(valor);
    if (!r.ok) {
      return onErro(
        r.motivo === "ambiguo" ? `Valor: ${r.mensagem} Escreva com vírgula, como 1.500,00 ou 1,50.` : `Valor: ${r.mensagem}`
      );
    }
    const v = r.valor;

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
