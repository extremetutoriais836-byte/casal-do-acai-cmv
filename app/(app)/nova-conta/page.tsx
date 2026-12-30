"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { useApp, useVocab } from "@/components/AppContext";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { PiorCaso } from "@/components/PrecoPorCanal";
import { comMudanca, PreferenciasAdicionais, type MudancaAdicionais } from "@/components/PreferenciasAdicionais";
import { Toast } from "@/components/Toast";
import { Botao, Card, PageTitulo, Vazio } from "@/components/ui";
import { calcularCopo } from "@/lib/calculo";
import { tituloCanal } from "@/lib/canais";
import { carregarCardapio, carregarGastoFixo, paraFichaCalc, type DadosCardapio } from "@/lib/cardapio";
import { traduzErroBanco } from "@/lib/erros";
import { brl } from "@/lib/format";
import { compararContas, type CopoComparado, type LadoDaConta } from "@/lib/novaConta";
import { TEXTO_PENDENCIA } from "@/lib/progresso";
import { paraLojaCalc } from "@/lib/restaurante";
import { revisar } from "@/lib/revisao";
import { supabase } from "@/lib/supabase";
import { carregarTemplates, precosDeExemplo } from "@/lib/templates";

/**
 * "Nova conta do CMV": cada copo na conta de sempre e na nova. Nada muda até
 * o clique; a troca vale para a loja toda, vai para o histórico e tem volta.
 */
export default function NovaContaPage() {
  const { restaurante, canais, config, recarregarRestaurante, recarregarContadores } = useApp();
  const { v, t } = useVocab();
  const [dados, setDados] = useState<DadosCardapio | null>(null);
  const [gastoFixo, setGastoFixo] = useState(0);
  const [exemplos, setExemplos] = useState<Map<string, number>>(new Map());
  const [ocupado, setOcupado] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const lojaId = restaurante?.id;
  const carregar = useCallback(async () => {
    if (!lojaId) return;
    try {
      const [d, g, modelos] = await Promise.all([
        carregarCardapio(supabase, lojaId),
        carregarGastoFixo(supabase, lojaId),
        carregarTemplates(supabase),
      ]);
      setDados(d);
      setGastoFixo(g);
      setExemplos(precosDeExemplo(modelos));
    } catch (e) {
      console.error("[nova conta] não carregou:", e);
      setErro(traduzErroBanco(e as never, t("carregar {seus|suas} {copos}")));
    }
  }, [lojaId, t]);

  useEffect(() => {
    void (async () => {
      await carregar();
    })();
  }, [carregar]);

  const emUso = restaurante?.regra_cmv === 2;
  const ligados = useMemo(() => canais.filter((c) => c.ativo), [canais]);
  const comparacao = useMemo(
    () =>
      dados && restaurante && ligados.length > 0
        ? compararContas({
            fichas: dados.fichas,
            insumoPorId: dados.insumoPorId,
            canais: ligados,
            calcular: (f, regra, canal) =>
              calcularCopo(
                paraFichaCalc(f, dados.insumoPorId),
                dados.calcPorId,
                paraLojaCalc({ ...restaurante, regra_cmv: regra }, gastoFixo, canal)
              ),
          })
        : null,
    [dados, restaurante, ligados, gastoFixo]
  );
  const alertas = useMemo(
    () => (dados ? revisar({ insumos: dados.insumos, fichas: dados.fichas, faixas: config.faixasInsumo, exemplos, nicho: v.nicho }).total : 0),
    [dados, config.faixasInsumo, exemplos, v]
  );

  async function mudar(fichaId: string, m: MudancaAdicionais) {
    if (ocupado) return;
    setOcupado(true);
    setErro(null);
    setDados((d) => d && comMudanca(d, fichaId, m));
    const { error } = m.item
      ? await supabase.from("ingredientes_ficha").update({ quase_sempre: m.item.quase_sempre }).eq("id", m.item.id)
      : await supabase.from("fichas_tecnicas").update(m.ficha ?? {}).eq("id", fichaId);
    if (error) {
      console.error("[nova conta] preferências:", error);
      setErro(traduzErroBanco(error, "salvar"));
    }
    await carregar();
    setOcupado(false);
  }

  async function trocar(regra: 1 | 2) {
    setConfirmar(false);
    setOcupado(true);
    setErro(null);
    const { error } = await supabase.rpc("trocar_regra_cmv", { p_regra: regra });
    if (error) {
      console.error("[nova conta] trocar:", error);
      setErro(traduzErroBanco(error, "trocar a conta"));
    } else {
      setAviso(regra === 2 ? t("Pronto. A conta nova vale para {todos os|todas as} {copos}.") : "Voltou para a conta de antes. Seus preços são os mesmos de lá.");
      await recarregarRestaurante();
      await recarregarContadores();
    }
    setOcupado(false);
  }

  if (!dados || !comparacao || !restaurante) {
    return (
      <>
        <Titulo />
        {erro ? <p className="text-sm font-medium text-loss">{erro}</p> : <Vazio>Fazendo as duas contas…</Vazio>}
      </>
    );
  }

  // Comparar em cima de cadastro errado engana. Quem já usa pode voltar sempre.
  if (!emUso && alertas > 0) {
    return (
      <>
        <Titulo />
        <div className="flex items-start gap-3 rounded-2xl border border-warn/30 bg-warn-soft p-5">
          <TriangleAlert size={20} className="mt-0.5 shrink-0 text-warn" />
          <div>
            <p className="text-lg font-extrabold text-ink">Primeiro, confira seu cadastro</p>
            <p className="mt-1 text-sm text-ink">
              {alertas === 1 ? "Uma coisa parece errada" : `${alertas} coisas parecem erradas`}. Com número errado, a comparação
              também sai errada.
            </p>
            <Link href="/revisar" className="mt-3 inline-block text-sm font-semibold text-brand underline">
              Revisar meu cadastro
            </Link>
          </div>
        </div>
      </>
    );
  }

  if (comparacao.copos.length === 0) {
    return (
      <>
        <Titulo />
        <Vazio>
          {t("Ainda não há {copo} {montado|montada} para comparar.")}{" "}
          <Link href="/fichas" className="font-semibold text-brand underline">
            {t("Montar {meus|minhas} {copos}")}
          </Link>
          .
        </Vazio>
      </>
    );
  }

  const { comparaveis, mudamPreco, diferencaMedia } = comparacao;

  return (
    <>
      <Titulo />
      {erro && (
        <p className="mb-4 rounded-lg border border-loss/30 bg-loss-soft px-4 py-3 text-sm font-medium text-loss" role="alert">
          {erro}
        </p>
      )}

      <Card>
        <h2 className="text-sm font-bold text-ink">O que muda</h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-ink">
          <li>
            <strong>Adicionais grátis:</strong> {emUso ? "antes contavam" : "hoje contam"} os mais caros. Na nova, conta inteiro o que quase todo mundo pega e a
            média dos outros.
          </li>
          <li>
            <strong>Folga:</strong> na nova, vale só para a comida. {emUso ? "Antes valia" : "Hoje vale"} {t("também para {asEmbalagens}.")}
          </li>
          <li>
            <strong>O outro lado:</strong> se o cliente pegar os mais caros, sobra menos. Esse valor aparece sempre ao lado do preço.
          </li>
        </ul>
        {comparaveis > 0 && (
          <p className="mt-3 rounded-lg bg-surface px-3 py-2 text-sm text-ink ring-1 ring-line">
            {Math.abs(diferencaMedia) < 0.005 ? (
              t("O custo médio d{os seus|as suas} {copos} não muda.")
            ) : (
              <>
                O custo {diferencaMedia < 0 ? "cai" : "sobe"} <strong>{brl(Math.abs(diferencaMedia))}</strong> {t("por {copo}")}, em média.
              </>
            )}{" "}
            O preço sugerido muda em <strong>{mudamPreco}</strong> de {comparaveis} {comparaveis === 1 ? v.copo : v.copos}.
          </p>
        )}
      </Card>

      <ul className="mt-4 grid items-start gap-4 lg:grid-cols-2">
        {comparacao.copos.map((c) => (
          <li key={c.ficha.id}>
            <CartaoComparado c={c} dados={dados} emUso={emUso} ocupado={ocupado} onMudar={(m) => void mudar(c.ficha.id, m)} />
          </li>
        ))}
      </ul>

      <div className="mt-6 rounded-2xl border border-line bg-card p-5">
        {emUso ? (
          <>
            <p className="text-sm font-bold text-ink">A conta nova está em uso na loja toda.</p>
            <p className="mt-1 text-sm text-muted">Voltar traz de novo o custo e o preço da conta de antes.</p>
            <Botao variante="secundario" className="mt-4 w-full py-3" disabled={ocupado} onClick={() => void trocar(1)}>
              {ocupado ? "Salvando…" : "Voltar para a conta de antes"}
            </Botao>
          </>
        ) : (
          <>
            <p className="text-sm text-ink">
              Vale para <strong>a loja toda</strong>. Nada muda nos seus aplicativos: quem troca o preço lá é você. Dá para voltar
              quando quiser.
            </p>
            <Botao className="mt-4 w-full py-3" disabled={ocupado} onClick={() => setConfirmar(true)}>
              {ocupado ? "Salvando…" : "Usar a nova conta"}
            </Botao>
            <Link href="/dashboard" className="mt-3 block text-center text-sm text-muted underline">
              Continuar com a conta de hoje
            </Link>
          </>
        )}
      </div>

      <ConfirmDialog
        aberto={confirmar}
        titulo="Usar a nova conta?"
        mensagem={`O custo e o preço sugerido ${t("de {todos os|todas as} {copos}")} passam para a conta nova. ${
          mudamPreco === 0 ? "Nenhum preço sugerido muda agora." : `O preço sugerido muda em ${mudamPreco} de ${comparaveis}.`
        } Dá para voltar aqui mesmo.`}
        confirmarLabel="Usar a nova conta"
        perigo={false}
        onConfirmar={() => void trocar(2)}
        onCancelar={() => setConfirmar(false)}
      />
      <Toast mensagem={aviso} onFechar={() => setAviso(null)} />
    </>
  );
}

function Titulo() {
  const { t } = useVocab();
  return (
    <PageTitulo
      etapa="Consultar"
      titulo="Nova conta do CMV"
      subtitulo={t("Compare o custo e o preço de cada {copo} antes de trocar. Quem decide é você.")}
    />
  );
}

function CartaoComparado({
  c,
  dados,
  emUso,
  ocupado,
  onMudar,
}: {
  c: CopoComparado;
  dados: DadosCardapio;
  emUso: boolean;
  ocupado: boolean;
  onMudar: (m: MudancaAdicionais) => void;
}) {
  const lugares = (c.nova.precos.length > 0 ? c.nova.precos : c.antes.precos).map((p) => p.canal);
  return (
    <Card>
      <h3 className="break-words text-sm font-bold text-brand-deep">{c.ficha.nome_prato}</h3>
      {c.motivo ? (
        <p className="mt-2 text-sm text-ink">
          {TEXTO_PENDENCIA[c.motivo]}.{" "}
          <Link href={`/fichas?copo=${c.ficha.id}`} className="font-semibold text-brand underline">
            Confira o cadastro
          </Link>
        </p>
      ) : (
        <>
          {c.temAdicionais && (
            <div className="mt-3">
              <PreferenciasAdicionais ficha={c.ficha} insumoPorId={dados.insumoPorId} ocupado={ocupado} onMudar={onMudar} />
            </div>
          )}
          <table className="mt-3 w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th scope="col" className="py-1 font-medium">
                  <span className="sr-only">O quê</span>
                </th>
                <th scope="col" className="py-1 text-right font-medium">
                  {emUso ? "Antes" : "Hoje"}
                </th>
                <th scope="col" className="py-1 text-right font-bold text-brand">
                  {emUso ? "Nova, em uso" : "Nova"}
                </th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              <tr className="border-t border-line">
                <th scope="row" className="py-2 text-left font-medium text-ink">
                  Custo
                </th>
                <td className="py-2 text-right text-ink">{brl(c.antes.custo)}</td>
                <td className="py-2 text-right font-bold text-ink">{brl(c.nova.custo)}</td>
              </tr>
              {lugares.map((canal) => (
                <tr key={canal.id} className="border-t border-line">
                  <th scope="row" className="py-2 text-left font-medium text-ink">
                    Preço · {tituloCanal(canal.id)}
                  </th>
                  <Preco lado={c.antes} canalId={canal.id} />
                  <Preco lado={c.nova} canalId={canal.id} forte />
                </tr>
              ))}
            </tbody>
          </table>
          <PiorCaso precos={c.nova.precos} className="mt-2" />
        </>
      )}
    </Card>
  );
}

function Preco({ lado, canalId, forte = false }: { lado: LadoDaConta; canalId: string; forte?: boolean }) {
  const r = lado.precos.find((p) => p.canal.id === canalId)?.r;
  return (
    <td className={`py-2 text-right ${forte ? "font-bold text-brand-deep" : "text-ink"}`}>
      {r ? (
        <>
          {brl(r.precoTabela)}
          <span className="block text-[11px] font-normal text-profit">sobra {brl(r.sobra)}</span>
        </>
      ) : (
        <span className="text-xs font-medium text-warn">{lado.confirmarLucro ? "confira o lucro" : "digite sua taxa"}</span>
      )}
    </td>
  );
}
