"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CircleCheck, TriangleAlert, Undo2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useApp, useVocab } from "@/components/AppContext";
import { FormIngrediente } from "@/components/FormIngrediente";
import { Toast } from "@/components/Toast";
import { Botao, Card, PageTitulo, Vazio } from "@/components/ui";
import type { LojaCalc } from "@/lib/calculo";
import { carregarCardapio, carregarGastoFixo, quantidadeBase, type DadosCardapio, type InsumoRow } from "@/lib/cardapio";
import { custoLegivel } from "@/lib/compra";
import { traduzErroBanco } from "@/lib/erros";
import { brl, unidadeDigitacao } from "@/lib/format";
import { textoNumero } from "@/lib/numero";
import { paraLojaCalc } from "@/lib/restaurante";
import {
  comoDesfazer,
  impactoNosCopos,
  revisar,
  textoHistorico,
  type CartaoCopo,
  type CartaoIngrediente,
  type CartaoTroca,
  type ImpactoCopo,
  type LinhaHistorico,
  type UsoNoCopo,
} from "@/lib/revisao";
import { confirmarAlerta } from "@/lib/sanidade";
import { carregarTemplates, precosDeExemplo } from "@/lib/templates";

/**
 * "Revisar meu cadastro": tudo o que parece errado na conta, com o antes e
 * o depois. Nada é corrigido sozinho — só no clique, e dá para desfazer.
 */

const ULTIMAS = 30;
const MOSTRAR = 8;

type Gravacao = PromiseLike<{ error: { hint?: string | null; message?: string; code?: string } | null }>;

export default function RevisarPage() {
  const { restaurante, principal, config, recarregarContadores, recarregarRestaurante } = useApp();
  const { v, t } = useVocab();
  const [dados, setDados] = useState<DadosCardapio | null>(null);
  const [gastoFixo, setGastoFixo] = useState(0);
  const [exemplos, setExemplos] = useState<Map<string, number>>(new Map());
  const [historico, setHistorico] = useState<LinhaHistorico[]>([]);
  const [corrigindo, setCorrigindo] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    if (!restaurante) return;
    try {
      const [d, g, modelos, h] = await Promise.all([
        carregarCardapio(supabase, restaurante.id),
        carregarGastoFixo(supabase, restaurante.id),
        carregarTemplates(supabase),
        supabase
          .from("historico_cadastro")
          .select("id, motivo, antes, depois, criado_em")
          .eq("restaurante_id", restaurante.id)
          .order("criado_em", { ascending: false })
          .limit(ULTIMAS),
      ]);
      if (h.error) throw h.error;
      setDados(d);
      setGastoFixo(g);
      setExemplos(precosDeExemplo(modelos));
      setHistorico((h.data as unknown as LinhaHistorico[]) ?? []);
    } catch (e) {
      console.error("[revisar] não carregou:", e);
      setErro(traduzErroBanco(e as never, "carregar seu cadastro"));
    }
  }, [restaurante]);

  useEffect(() => {
    void (async () => {
      await carregar();
    })();
  }, [carregar]);

  const revisao = useMemo(
    () =>
      dados
        ? revisar({ insumos: dados.insumos, fichas: dados.fichas, faixas: config.faixasInsumo, exemplos, nicho: v.nicho })
        : null,
    [dados, config.faixasInsumo, exemplos, v]
  );

  async function gravar(acao: () => Gravacao, sucesso: string) {
    if (ocupado) return;
    setOcupado(true);
    setErro(null);
    const { error } = await acao();
    if (error) {
      console.error("[revisar] não gravou:", error);
      setErro(
        error.hint === "itens_mudaram"
          ? t("{Os|As} {copos} mudaram enquanto você revisava. Nada foi salvo. Confira de novo.")
          : traduzErroBanco(error, "salvar")
      );
    } else {
      setAviso(sucesso);
    }
    // Também relê a loja: "Desfazer" pode ter voltado a conta do CMV.
    await recarregarRestaurante();
    await carregar();
    await recarregarContadores();
    setOcupado(false);
  }

  if (!dados || !revisao || !restaurante || !principal) {
    return (
      <>
        <Titulo />
        {erro ? <p className="text-sm font-medium text-loss">{erro}</p> : <Vazio>Conferindo seu cadastro…</Vazio>}
      </>
    );
  }

  const loja = paraLojaCalc(restaurante, gastoFixo, principal);
  const base = { insumos: dados.insumos, fichas: dados.fichas, loja };
  const nomes = new Map(dados.insumos.map((i) => [i.id, i.nome]));

  return (
    <>
      <Titulo />
      {erro && (
        <p className="mb-4 rounded-lg border border-loss/30 bg-loss-soft px-4 py-3 text-sm font-medium text-loss" role="alert">
          {erro}
        </p>
      )}

      {revisao.total === 0 ? (
        <div className="flex items-center gap-3 rounded-2xl border border-line bg-card p-5">
          <CircleCheck size={22} className="shrink-0 text-profit" />
          <p className="text-sm text-ink">Nada parece errado no seu cadastro.</p>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-muted">
            {revisao.total === 1 ? "1 item para revisar." : `${revisao.total} itens para revisar.`} Nada muda sozinho: você
            corrige ou diz que está certo.
          </p>
          {revisao.ingredientes.map((c) =>
            corrigindo === c.insumo.id ? (
              <FormIngrediente
                key={c.insumo.id}
                original={c.insumo}
                restauranteId={restaurante.id}
                faixas={config.faixasInsumo}
                pesos={config.pesosMedios}
                noCopoSugerido={c.noCopo}
                impacto={(linha, itens) => (
                  <AntesDepois
                    ingrediente={[
                      custoLegivel(c.insumo.preco_pago, c.insumo.quantidade_embalagem, c.insumo.unidade_medida),
                      custoLegivel(linha.preco_pago, linha.quantidade_embalagem, linha.unidade_medida),
                    ]}
                    copos={impactoNosCopos({
                      ...base,
                      insumoNovo: { ...c.insumo, ...linha } as InsumoRow,
                      itensNovos: new Map(itens.map((i) => [i.id, { quantidade: i.quantidade }])),
                    })}
                  />
                )}
                onCancelar={() => setCorrigindo(null)}
                onSalvo={async () => {
                  setCorrigindo(null);
                  setAviso(`${c.insumo.nome} corrigido.`);
                  await carregar();
                  await recarregarContadores();
                }}
              />
            ) : (
              <CartaoDoIngrediente
                key={c.insumo.id}
                cartao={c}
                loja={loja}
                dados={dados}
                ocupado={ocupado}
                onEditar={() => setCorrigindo(c.insumo.id)}
                onCorrigir={(p) =>
                  void gravar(
                    () =>
                      supabase.rpc("corrigir_insumo", {
                        p_insumo_id: c.insumo.id,
                        p_dados: { ...p.dados, motivo: "revisao" },
                        p_itens: p.itens,
                      }),
                    `${c.insumo.nome} corrigido.`
                  )
                }
                onConfirmar={() =>
                  void gravar(
                    () =>
                      supabase.rpc("corrigir_insumo", {
                        p_insumo_id: c.insumo.id,
                        p_dados: {
                          alertas_confirmados: c.alertas.reduce(confirmarAlerta, c.insumo.alertas_confirmados ?? []),
                          motivo: "confirmou",
                        },
                        p_itens: c.usos.map((u) => ({ id: u.item.id })),
                      }),
                    "Anotado. Só volta a perguntar se você mudar os números."
                  )
                }
              />
            )
          )}

          {revisao.trocas.map((x) => (
            <CartaoDaTroca
              key={`${x.de.id}-${x.para.id}`}
              troca={x}
              copos={impactoNosCopos({
                ...base,
                itensNovos: new Map(x.itens.map((i) => [i.item.id, { quantidade: i.quantidade, insumo_id: x.para.id }])),
              })}
              ocupado={ocupado}
              onTrocar={() =>
                void gravar(
                  () =>
                    supabase.rpc("trocar_insumo", {
                      p_de: x.de.id,
                      p_para: x.para.id,
                      p_itens: x.itens.map((i) => ({ id: i.item.id, quantidade: i.quantidade })),
                    }),
                  `${t("{Seus|Suas} {copos} agora usam")} ${x.para.nome}.`
                )
              }
            />
          ))}

          {revisao.copos.map((c) => (
            <CartaoDoCopo
              key={c.ficha.id}
              cartao={c}
              ocupado={ocupado}
              onConfirmar={() =>
                void gravar(
                  () =>
                    supabase
                      .from("fichas_tecnicas")
                      .update({ alertas_confirmados: c.alertas.reduce(confirmarAlerta, c.ficha.alertas_confirmados ?? []) })
                      .eq("id", c.ficha.id),
                  t("Anotado. Só volta a perguntar se você mudar {o|a} {copo}.")
                )
              }
            />
          ))}
        </div>
      )}

      {historico.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-2 text-sm font-bold text-ink">Últimas mudanças</h2>
          <ul className="divide-y divide-line rounded-2xl border border-line bg-card px-4">
            {historico.slice(0, MOSTRAR).map((h) => {
              const d = comoDesfazer(h, historico, { ...dados, regra: restaurante.regra_cmv });
              return (
                <li key={h.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="break-words text-sm text-ink">{textoHistorico(h, nomes, v)}</p>
                    <p className="text-xs text-muted">{quando(h.criado_em)}</p>
                  </div>
                  {d && (
                    <button
                      type="button"
                      disabled={ocupado}
                      aria-label={`Desfazer ${textoHistorico(h, nomes, v)}`}
                      onClick={() =>
                        void gravar(() => supabase.rpc(d.funcao, d.args), "Desfeito. Voltou exatamente como estava.")
                      }
                      className="flex shrink-0 items-center gap-1 rounded-lg bg-line/60 px-3 py-1.5 text-xs font-semibold text-ink hover:bg-line disabled:opacity-60"
                    >
                      <Undo2 size={13} /> Desfazer
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <Toast mensagem={aviso} onFechar={() => setAviso(null)} />
    </>
  );
}

function Titulo() {
  return (
    <PageTitulo
      etapa="Consultar"
      titulo="Revisar meu cadastro"
      subtitulo="O que parece errado, com o antes e o depois de cada correção."
    />
  );
}

/* ------------------------------------------------------------------ */

function CartaoDoIngrediente({
  cartao: c,
  loja,
  dados,
  ocupado,
  onEditar,
  onCorrigir,
  onConfirmar,
}: {
  cartao: CartaoIngrediente;
  loja: LojaCalc;
  dados: DadosCardapio;
  ocupado: boolean;
  onEditar: () => void;
  onCorrigir: (p: NonNullable<CartaoIngrediente["proposta"]>) => void;
  onConfirmar: () => void;
}) {
  const p = c.proposta;
  const novo = p ? ({ ...c.insumo, ...p.dados } as InsumoRow) : null;
  const { t } = useVocab();
  const custo = (i: InsumoRow) => custoLegivel(i.preco_pago, i.quantidade_embalagem, i.unidade_medida);
  return (
    <Card>
      <h2 className="text-base font-bold text-brand-deep">{c.insumo.nome}</h2>
      <p className="text-xs text-muted">Hoje: {custo(c.insumo) ?? "sem preço"}</p>
      <Avisos mensagens={c.alertas.map((a) => a.mensagem)} />

      {p && novo ? (
        <AntesDepois
          ingrediente={[custo(c.insumo), custo(novo)]}
          copos={impactoNosCopos({
            insumos: dados.insumos,
            fichas: dados.fichas,
            loja,
            insumoNovo: novo,
            itensNovos: new Map(p.itens.map((i) => [i.id, { quantidade: i.quantidade }])),
          })}
          quantidades={c.usos.flatMap((u) => {
            const q = p.itens.find((i) => i.id === u.item.id)?.quantidade;
            return q === undefined ? [] : [{ uso: u, de: c.insumo, depois: q }];
          })}
        />
      ) : (
        c.usos.length > 0 && (
          <p className="mt-2 text-xs text-muted">
            {t("N{os|as} {copos}")}:{" "}
            {c.usos.map((u) => `${u.ficha.nome_prato}, ${medida(Number(u.item.quantidade_utilizada), c.insumo)}`).join(" · ")}.
          </p>
        )
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {p && (
          <Botao disabled={ocupado} onClick={() => onCorrigir(p)}>
            Corrigir assim
          </Botao>
        )}
        <Botao variante={p ? "secundario" : "primario"} disabled={ocupado} onClick={onEditar}>
          {p ? "Editar" : "Corrigir"}
        </Botao>
        {c.podeConfirmar && (
          <Botao variante="secundario" disabled={ocupado} onClick={onConfirmar}>
            Está certo
          </Botao>
        )}
      </div>
    </Card>
  );
}

function CartaoDaTroca({
  troca,
  copos,
  ocupado,
  onTrocar,
}: {
  troca: CartaoTroca;
  copos: ImpactoCopo[];
  ocupado: boolean;
  onTrocar: () => void;
}) {
  const { v, t } = useVocab();
  const custo = (i: InsumoRow) => custoLegivel(i.preco_pago, i.quantidade_embalagem, i.unidade_medida);
  return (
    <Card>
      <h2 className="text-base font-bold text-brand-deep">
        {troca.de.nome} → {troca.para.nome}
      </h2>
      <Avisos
        mensagens={[
          `${troca.itens.length === 1 ? `1 ${v.copo} usa` : `${troca.itens.length} ${v.copos} usam`} “${troca.de.nome}”, que é o ingrediente de exemplo. Você cadastrou “${troca.para.nome}”. ${t("Trocar n{os|as} {copos}?")}`,
        ]}
      />
      <AntesDepois ingrediente={[custo(troca.de), custo(troca.para)]} copos={copos} />
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Botao disabled={ocupado} onClick={onTrocar}>
          {t("Trocar n{os|as} {copos}")}
        </Botao>
        <span className="text-xs text-muted">
          São coisas diferentes?{" "}
          <Link href="/insumos" className="font-semibold text-brand underline">
            Confirme o preço de {troca.de.nome}
          </Link>
        </span>
      </div>
    </Card>
  );
}

function CartaoDoCopo({ cartao: c, ocupado, onConfirmar }: { cartao: CartaoCopo; ocupado: boolean; onConfirmar: () => void }) {
  const { t } = useVocab();
  return (
    <Card>
      <h2 className="text-base font-bold text-brand-deep">{c.ficha.nome_prato}</h2>
      <Avisos mensagens={c.alertas.map((a) => a.mensagem)} />
      <div className="mt-4 flex flex-wrap gap-2">
        <Link
          href={`/fichas?copo=${c.ficha.id}`}
          className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-vivid"
        >
          {t("Abrir {o|a} {copo}")}
        </Link>
        <Botao variante="secundario" disabled={ocupado} onClick={onConfirmar}>
          Está certo
        </Botao>
      </div>
    </Card>
  );
}

/** A mesma pergunta em 4 copos aparece uma vez só. */
function Avisos({ mensagens }: { mensagens: string[] }) {
  return (
    <ul className="mt-3 space-y-1.5">
      {[...new Set(mensagens)].map((m) => (
        <li key={m} className="flex gap-2 rounded-lg bg-warn-soft px-3 py-2 text-sm text-ink">
          <TriangleAlert size={15} className="mt-0.5 shrink-0 text-warn" />
          <span>{m}</span>
        </li>
      ))}
    </ul>
  );
}

function AntesDepois({
  ingrediente,
  copos,
  quantidades = [],
}: {
  ingrediente: [string | null, string | null];
  copos: ImpactoCopo[];
  quantidades?: { uso: UsoNoCopo; de: InsumoRow; depois: number }[];
}) {
  const { t } = useVocab();
  const linhas = [
    ...(ingrediente[0] !== ingrediente[1]
      ? [{ nome: "Ingrediente", antes: ingrediente[0] ?? "sem preço", depois: ingrediente[1] ?? "sem preço" }]
      : []),
    ...quantidades.map((q) => ({
      nome: `${t("Vai n{o|a}")} ${q.uso.ficha.nome_prato}`,
      antes: medida(Number(q.uso.item.quantidade_utilizada), q.de),
      depois: medida(q.depois, q.de),
    })),
    ...copos.map((c) => ({ nome: `${t("Custo d{o|a}")} ${c.nome}`, antes: brl(c.antes), depois: brl(c.depois) })),
  ];
  if (linhas.length === 0) return null;
  return (
    <table className="mt-3 w-full text-sm">
      <thead>
        <tr className="text-left text-xs text-muted">
          <th className="py-1 pr-2 font-medium">
            <span className="sr-only">O quê</span>
          </th>
          <th className="py-1 pr-2 text-right font-medium">Antes</th>
          <th className="py-1 text-right font-medium">Depois</th>
        </tr>
      </thead>
      <tbody>
        {linhas.map((l) => (
          <tr key={l.nome} className="border-t border-line align-top">
            <td className="py-1.5 pr-2 text-ink">{l.nome}</td>
            <td className="py-1.5 pr-2 text-right text-muted">{l.antes}</td>
            <td className="py-1.5 text-right font-bold text-brand-deep">{l.depois}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function medida(quantidade: number, i: InsumoRow): string {
  return `${textoNumero(Math.round(quantidadeBase(quantidade, i.unidade_medida) * 1000) / 1000)} ${unidadeDigitacao(i.unidade_medida)}`;
}

function quando(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}
