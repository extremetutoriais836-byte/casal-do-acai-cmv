"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Plus, TriangleAlert } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { AvisoNumero } from "@/components/AvisoNumero";
import { Ajuda } from "@/components/Ajuda";
import { useVocab } from "@/components/AppContext";
import { Botao, Card, Input, Rotulo, Select } from "@/components/ui";
import { quantidadeArmazenada, quantidadeBase, type InsumoRow } from "@/lib/cardapio";
import { categoriaPeloNome, categoriasDoNicho, NOME_CATEGORIA, type Categoria } from "@/lib/categorias";
import {
  estimarPeso,
  FORMAS_COMPRA,
  medidaLegivel,
  paraLinha,
  perguntaRendimento,
  resumoCompra,
  sugerirNoCopo,
  unidadeGravada,
  usoDe,
  usosPossiveis,
  usoSugerido,
  type LinhaInsumo,
  type PesoMedio,
  type Uso,
} from "@/lib/compra";
import { traduzErroBanco } from "@/lib/erros";
import { lerNumeroBR, numeroParaCampo, textoNumero, type LeituraNumero } from "@/lib/numero";
import {
  alertasPendentes,
  categoriaSalva,
  confirmarAlerta,
  conferirInsumo,
  conferirItem,
  deInsumoSalvo,
  type Alerta,
  type CadastroInsumo,
  type FaixaInsumo,
} from "@/lib/sanidade";
import { comoUnidade, type UnidadeCompra, type UnidadeMedida } from "@/lib/unidades";

type Falha = Extract<LeituraNumero, { ok: false }>;
type Campo = "nome" | "compra" | "preco" | "uso" | "rendimento";

/** Um copo que usa o ingrediente que está sendo editado. */
interface ItemUso {
  id: string;
  /** Na unidade gravada do ingrediente. */
  quantidade: number;
  copo: string;
  tamanhoMl: number | null;
}

const NOME_USO: Record<Uso, string> = { g: "gramas", ml: "ml", un: "unidades" };
const TEXTO_USO_DESCONHECIDO =
  "Não deu para ver em quais {copos} este ingrediente está. Sem isso, nada é salvo, para o custo del{es|as} não ficar errado.";

const falhaTexto = (mensagem: string): Falha => ({ ok: false, motivo: "texto", mensagem });
const arredondar = (n: number) => Math.round(n * 10000) / 10000;

/** O que será gravado, já conferido, à espera do "Está certo". */
interface Conferencia {
  linha: LinhaInsumo;
  categoria: Categoria | null;
  alertas: Alerta[];
  itens: { id: string; quantidade?: number }[];
  copos: { nome: string; texto: string }[];
}

/**
 * Cadastro do ingrediente pela compra: nome, como comprou, preço e, se
 * precisar, quanto rendeu. A conta aparece ANTES de gravar.
 *
 * Quem edita um ingrediente que já está em copos grava tudo junto
 * (`corrigir_insumo`): ou muda o ingrediente e os copos, ou não muda nada.
 */
export function FormIngrediente({
  original,
  restauranteId,
  faixas,
  pesos,
  noCopoSugerido,
  impacto,
  onSalvo,
  onCancelar,
}: {
  original: InsumoRow | null;
  restauranteId: string;
  faixas: FaixaInsumo[];
  pesos: PesoMedio[];
  /** Quantidade provável nos copos que parecem errados, em g/ml/un (id do item -> valor). */
  noCopoSugerido?: Record<string, number>;
  /** Custo dos copos afetados, hoje e com a mudança. Aparece antes do "Está certo". */
  impacto?: (linha: LinhaInsumo, itens: { id: string; quantidade?: number }[]) => React.ReactNode;
  /** Recebe o id do ingrediente gravado. */
  onSalvo: (id: string) => Promise<void> | void;
  onCancelar: () => void;
}) {
  const { v, t } = useVocab();
  const [inicial] = useState(() => (original ? deInsumoSalvo(original) : null));
  const [rendimentoInicial] = useState(() =>
    inicial?.rendimento?.quantidade ? medidaLegivel(inicial.rendimento.quantidade, inicial.rendimento.unidade) : null
  );

  const [nome, setNome] = useState(original?.nome ?? "");
  const [tipo, setTipo] = useState<Categoria | "outro" | null>(() => {
    const c = categoriaSalva(original?.categoria);
    return c === null ? "outro" : c ?? null;
  });
  const [compraQtd, setCompraQtd] = useState(() => campoDe(inicial?.compra.quantidade));
  const [formaEscolhida, setForma] = useState<UnidadeCompra | null>(inicial?.compra.unidade ?? null);
  const [preco, setPreco] = useState(() => campoDe(original?.preco_pago));
  const [usoEscolhido, setUso] = useState<Uso | null>(original ? usoDe(original.unidade_medida) : null);
  const [rendimento, setRendimento] = useState(() => campoDe(rendimentoInicial?.quantidade));
  const [rendUnidade, setRendUnidade] = useState<UnidadeMedida | null>(rendimentoInicial?.unidade ?? null);
  const [estimado, setEstimado] = useState(inicial?.rendimentoOrigem === "estimado");
  // Rendimento que veio do cadastro salvo e ainda não foi digitado de novo.
  const [rendimentoDeAntes, setRendimentoDeAntes] = useState(rendimentoInicial !== null);

  const [itens, setItens] = useState<ItemUso[] | "carregando" | "falhou">(original ? "carregando" : []);
  const [noCopo, setNoCopo] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(noCopoSugerido ?? {}).map(([id, v]) => [id, numeroParaCampo(v)]))
  );

  const [falhas, setFalhas] = useState<Record<string, Falha>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [conferencia, setConferencia] = useState<Conferencia | null>(null);
  const [salvando, setSalvando] = useState(false);
  const painel = useRef<HTMLDivElement>(null);

  /* ---------------- copos que usam o ingrediente ---------------- */

  const idOriginal = original?.id ?? null;
  const buscarItens = useCallback(async (): Promise<ItemUso[] | "falhou"> => {
    if (!idOriginal) return [];
    const { data, error } = await supabase
      .from("ingredientes_ficha")
      .select("id, quantidade_utilizada, fichas_tecnicas(nome_prato, tamanho_ml)")
      .eq("insumo_id", idOriginal);
    if (error || !data) {
      console.error("[ingrediente] erro ao ver em quais copos está:", error);
      return "falhou";
    }
    type Linha = {
      id: string;
      quantidade_utilizada: number;
      fichas_tecnicas: { nome_prato: string; tamanho_ml: number | null } | null;
    };
    return (data as unknown as Linha[]).map((l) => ({
      id: l.id,
      quantidade: Number(l.quantidade_utilizada),
      copo: l.fichas_tecnicas?.nome_prato ?? "Item",
      tamanhoMl: l.fichas_tecnicas?.tamanho_ml ?? null,
    }));
  }, [idOriginal]);

  useEffect(() => {
    if (!idOriginal) return;
    let vale = true;
    void (async () => {
      const r = await buscarItens();
      if (vale) setItens(r);
    })();
    return () => {
      vale = false;
    };
  }, [idOriginal, buscarItens]);

  /* ---------------- o que dá para deduzir do que já foi digitado ---------------- */

  const categoria: Categoria | null = tipo === "outro" ? null : tipo ?? categoriaPeloNome(nome, v.nicho);
  // Um tipo salvo que não está na lista desta loja continua aparecendo.
  const lista = categoriasDoNicho(v.nicho);
  const categorias = categoria && !lista.includes(categoria) ? [...lista, categoria] : lista;
  const forma: UnidadeCompra =
    formaEscolhida ?? (categoria === "embalagem" || categoria === "pao" ? "un" : categoria === "liquido" ? "L" : "kg");
  const possiveis = usosPossiveis(forma);
  const uso = usoEscolhido && possiveis.includes(usoEscolhido) ? usoEscolhido : usoSugerido(categoria, forma);
  const compra = { quantidade: numero(compraQtd), unidade: forma };
  const pergunta = uso ? perguntaRendimento(categoria, compra, uso, t("{o|a} {copo}")) : null;
  const unidadeRend = rendUnidade && pergunta?.unidades.includes(rendUnidade) ? rendUnidade : pergunta?.unidades[0] ?? "g";
  const estimativa = pergunta && uso === "g" ? estimarPeso(nome, compra, pesos) : null;
  const mudouMedida = original !== null && uso !== null && usoDe(original.unidade_medida) !== uso;
  const usaCopos = Array.isArray(itens) && itens.length > 0;
  const semCopos = original !== null && !Array.isArray(itens);

  function cadastro(): CadastroInsumo | null {
    if (!uso) return null;
    const rend = pergunta ? numero(rendimento) : null;
    return {
      nome,
      categoria,
      preco: numero(preco),
      compra,
      unidadeUso: unidadeGravada(uso, original?.unidade_medida),
      rendimento: rend === null ? null : { quantidade: rend, unidade: unidadeRend },
      rendimentoOrigem: rend === null ? null : estimado ? "estimado" : "medido",
    };
  }

  const c = cadastro();
  const linha = c && c.preco ? paraLinha(c) : null;

  /** Quantidade de cada copo, como aparece no campo (g, ml ou un). */
  function campoDoCopo(i: ItemUso): string {
    if (noCopo[i.id] !== undefined) return noCopo[i.id];
    if (!original) return "";
    if (!mudouMedida) return numeroParaCampo(arredondar(quantidadeBase(i.quantidade, original.unidade_medida)));
    const s = linha ? sugerirNoCopo(i.quantidade, original.unidade_medida, linha) : null;
    return s ? numeroParaCampo(s) : "";
  }

  const confirmados = original?.alertas_confirmados ?? [];
  const mostrarCopos =
    usaCopos &&
    (mudouMedida ||
      itens.some(
        (i) =>
          alertasPendentes(
            conferirItem(
              { nomeInsumo: nome, categoria, unidadeInsumo: comoUnidade(original!.unidade_medida), quantidade: i.quantidade },
              { tamanhoMl: i.tamanhoMl, nicho: v.nicho }
            ),
            confirmados
          ).length > 0
      ));

  /* ---------------- digitação ---------------- */

  /** Qualquer mudança fecha a conta: ela sempre fala do que está nos campos. */
  function mexeu(campo?: string) {
    setConferencia(null);
    setErro(null);
    if (campo) setFalhas((f) => Object.fromEntries(Object.entries(f).filter(([k]) => k !== campo)));
  }

  function mudarCompra(texto: string, novaForma: UnidadeCompra) {
    setCompraQtd(texto);
    if (novaForma !== forma) {
      setForma(novaForma);
      setRendimento("");
      setRendimentoDeAntes(false);
      setEstimado(false);
    } else {
      const q = numero(texto);
      if (estimado) {
        const e = estimarPeso(nome, { quantidade: q, unidade: novaForma }, pesos);
        setRendimento(e ? numeroParaCampo(e.total) : "");
        if (e) setRendUnidade("g");
      } else if (rendimentoDeAntes && rendimentoInicial && inicial?.compra.quantidade) {
        // Comprou outra quantidade do mesmo: rende na mesma proporção.
        setRendimento(
          q ? numeroParaCampo(Math.round((rendimentoInicial.quantidade * q * 10) / inicial.compra.quantidade) / 10) : ""
        );
      }
    }
    mexeu("compra");
  }

  function mudarRendimento(texto: string) {
    setRendimento(texto);
    setRendimentoDeAntes(false);
    setEstimado(false);
    mexeu("rendimento");
  }

  /* ---------------- conferir e gravar ---------------- */

  function verConta(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setConferencia(null);
    const f: Record<string, Falha> = {};
    if (!nome.trim()) f.nome = falhaTexto("Dê um nome ao ingrediente.");
    const lq = lerNumeroBR(compraQtd);
    if (!lq.ok) f.compra = lq;
    else if (lq.valor === 0) f.compra = falhaTexto("Coloque quanto veio na compra.");
    const lp = lerNumeroBR(preco);
    if (!lp.ok) f.preco = lp;
    else if (lp.valor === 0) f.preco = falhaTexto("O preço não pode ser zero. Coloque quanto você pagou.");
    if (!uso) f.uso = falhaTexto(t("Escolha como você mede n{o|a} {copo}."));
    if (pergunta && (pergunta.obrigatoria || rendimento.trim())) {
      const lr = lerNumeroBR(rendimento);
      if (!lr.ok) f.rendimento = lr.motivo === "vazio" ? falhaTexto("Sem isso não dá para fazer a conta.") : lr;
      else if (lr.valor === 0) f.rendimento = falhaTexto("Precisa ser maior que zero.");
    }
    if (mostrarCopos) {
      for (const i of itens as ItemUso[]) {
        const l = lerNumeroBR(campoDoCopo(i));
        if (!l.ok) f[i.id] = l.motivo === "vazio" ? falhaTexto(t("Coloque quanto vai nest{e|a} {copo}.")) : l;
        else if (l.valor === 0) f[i.id] = falhaTexto("Precisa ser maior que zero.");
      }
    }
    setFalhas(f);
    if (Object.keys(f).length > 0) return setErro("Confira os campos marcados.");
    if (semCopos) return setErro(itens === "carregando" ? t("Só um instante, vendo em quais {copos} ele está…") : "Toque em “Tentar de novo”, aqui em cima.");
    if (!linha || !uso) return setErro("Não deu para fechar a conta. Confira a quantidade e quanto rendeu.");

    // Confere o que VAI para o banco, com as mesmas casas decimais, para a
    // resposta "está certo" continuar valendo quando o ingrediente for relido.
    const salvo = deInsumoSalvo(linha);
    const compraIgual =
      inicial !== null && inicial.compra.quantidade === salvo.compra.quantidade && inicial.compra.unidade === salvo.compra.unidade;
    const alertas = conferirInsumo(
      { ...salvo, comoCompra: compraIgual ? inicial.comoCompra : null },
      { faixas, nicho: v.nicho }
    );
    const bloqueio = alertas.find((a) => a.nivel === "bloqueia");
    if (bloqueio) return setErro(bloqueio.mensagem);

    const paraGravar: Conferencia["itens"] = [];
    const copos: Conferencia["copos"] = [];
    for (const i of itens as ItemUso[]) {
      if (!mostrarCopos) {
        paraGravar.push({ id: i.id });
        continue;
      }
      const digitado = numero(campoDoCopo(i)) ?? 0;
      const quantidade = arredondar(quantidadeArmazenada(digitado, linha.unidade_medida));
      if (quantidade <= 0) {
        setFalhas({ [i.id]: falhaTexto("Quantidade pequena demais.") });
        return setErro("Confira os campos marcados.");
      }
      paraGravar.push(!mudouMedida && quantidade === i.quantidade ? { id: i.id } : { id: i.id, quantidade });
      copos.push({ nome: i.copo, texto: `${textoNumero(digitado)} ${uso}` });
      alertas.push(
        ...conferirItem(
          { nomeInsumo: nome, categoria, unidadeInsumo: comoUnidade(linha.unidade_medida), quantidade },
          { tamanhoMl: i.tamanhoMl, nicho: v.nicho }
        )
      );
    }
    setConferencia({ linha, categoria, alertas, itens: paraGravar, copos });
    requestAnimationFrame(() => painel.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  }

  async function gravar() {
    if (!conferencia) return;
    setSalvando(true);
    setErro(null);
    const colunas = {
      nome: conferencia.linha.nome,
      preco_pago: conferencia.linha.preco_pago,
      quantidade_embalagem: conferencia.linha.quantidade_embalagem,
      // Mesma medida: mantém o texto que já estava gravado, letra por letra.
      unidade_medida: original && !mudouMedida ? original.unidade_medida : conferencia.linha.unidade_medida,
      categoria: tipo === "outro" ? "outro" : conferencia.categoria,
      compra_quantidade: conferencia.linha.compra_quantidade,
      compra_unidade: conferencia.linha.compra_unidade,
      rendimento_origem: conferencia.linha.rendimento_origem,
      alertas_confirmados: conferencia.alertas.reduce<string[]>(confirmarAlerta, []),
      conferido_em: new Date().toISOString(),
    };
    let id = original?.id ?? "";
    const { data, error } = original
      ? await supabase.rpc("corrigir_insumo", {
          p_insumo_id: original.id,
          p_dados: { ...colunas, motivo: "edicao" },
          p_itens: conferencia.itens,
        })
      : await supabase.from("insumos").insert({ ...colunas, restaurante_id: restauranteId }).select("id").single();
    if (error) {
      console.error("[ingrediente] erro ao salvar:", error);
      setSalvando(false);
      setConferencia(null);
      if (error.hint === "itens_mudaram") {
        setItens("carregando");
        setItens(await buscarItens());
        setErro(t("{Os|As} {copos} com este ingrediente mudaram enquanto você editava. Nada foi salvo. Confira de novo."));
        return;
      }
      setErro(traduzErroBanco(error, "salvar o ingrediente"));
      return;
    }
    if (!original) id = (data as { id: string }).id;
    await onSalvo(id);
  }

  /* ---------------- tela ---------------- */

  const resumo = conferencia ? resumoCompra(conferencia.linha, conferencia.categoria) : null;
  const pendentes = conferencia ? alertasPendentes(conferencia.alertas, confirmados) : [];

  const aviso = (campo: Campo | string, onEscolher?: (v: number) => void) => (
    <AvisoNumero falha={falhas[campo] ?? null} onEscolher={onEscolher} />
  );

  return (
    <Card tour="form-insumo" className={original ? "border-profit ring-1 ring-profit/30" : ""}>
      <h2 className="mb-4 text-sm font-bold text-ink">{original ? "Editando ingrediente" : "Adicionar ingrediente"}</h2>
      <form onSubmit={verConta} noValidate>
        <fieldset disabled={salvando} className="grid gap-4 sm:grid-cols-2">
          <label>
            <Rotulo>Ingrediente</Rotulo>
            <Input
              value={nome}
              onChange={(e) => {
                setNome(e.target.value);
                mexeu("nome");
              }}
              placeholder={`Ex: ${v.exemploIngrediente}`}
            />
            {aviso("nome")}
          </label>

          <label>
            <Rotulo>Tipo</Rotulo>
            <Select
              value={tipo ?? categoria ?? ""}
              onChange={(e) => {
                setTipo((e.target.value || null) as Categoria | "outro" | null);
                mexeu();
              }}
            >
              {!tipo && !categoria && <option value="">Escolha, se souber</option>}
              {categorias.map((k) => (
                <option key={k} value={k}>
                  {NOME_CATEGORIA[k]}
                </option>
              ))}
              <option value="outro">Outro</option>
            </Select>
          </label>

          <div role="group" aria-labelledby="como-comprou">
            <div className="flex items-start justify-between gap-2">
              <span id="como-comprou">
                <Rotulo ajuda="O que veio da loja, na última vez">Como você comprou?</Rotulo>
              </span>
              <Ajuda sobre="pacote" />
            </div>
            <div className="flex gap-2">
              <Input
                aria-label="Quantidade comprada"
                inputMode="decimal"
                className="w-24"
                value={compraQtd}
                onChange={(e) => mudarCompra(e.target.value, forma)}
                placeholder="Ex: 12"
              />
              <Select
                aria-label="Forma da compra"
                className="w-auto min-w-0 flex-1"
                value={forma}
                onChange={(e) => mudarCompra(compraQtd, e.target.value as UnidadeCompra)}
              >
                {FORMAS_COMPRA.map((f) => (
                  <option key={f.valor} value={f.valor}>
                    {f.nome}
                  </option>
                ))}
              </Select>
            </div>
            {aviso("compra", (v) => mudarCompra(numeroParaCampo(v), forma))}
            {inicial?.comoCompra && (
              <p className="mt-1 text-xs text-muted">Antes você anotou: {inicial.comoCompra}</p>
            )}
          </div>

          <div>
            <label>
              <Rotulo ajuda="O total da compra">Quanto você pagou?</Rotulo>
              <Input
                inputMode="decimal"
                value={preco}
                onChange={(e) => {
                  setPreco(e.target.value);
                  mexeu("preco");
                }}
                placeholder="Ex: 9,99"
              />
            </label>
            {aviso("preco", (v) => {
              setPreco(numeroParaCampo(v));
              mexeu("preco");
            })}
          </div>

          {possiveis.length > 1 && (
            <label>
              <Rotulo>{t("N{o|a} {copo}, você mede em")}</Rotulo>
              <Select
                value={uso ?? ""}
                disabled={semCopos}
                onChange={(e) => {
                  setUso(e.target.value as Uso);
                  mexeu("uso");
                }}
              >
                {!uso && <option value="">Escolha</option>}
                {possiveis.map((u) => (
                  <option key={u} value={u}>
                    {NOME_USO[u]}
                  </option>
                ))}
              </Select>
              {aviso("uso")}
            </label>
          )}

          {pergunta && (
            <div role="group" aria-labelledby="rendimento">
              <span id="rendimento">
                <Rotulo ajuda={pergunta.ajuda}>{pergunta.texto}</Rotulo>
              </span>
              <div className="flex items-center gap-2">
                <Input
                  aria-label={pergunta.texto}
                  inputMode="decimal"
                  className="w-24"
                  value={rendimento}
                  onChange={(e) => mudarRendimento(e.target.value)}
                  placeholder={unidadeRend === "un" ? "Ex: 50" : unidadeRend === "g" || unidadeRend === "ml" ? "Ex: 900" : "Ex: 8,5"}
                />
                {pergunta.unidades.length > 1 ? (
                  <Select
                    aria-label="Unidade do rendimento"
                    className="w-20"
                    value={unidadeRend}
                    onChange={(e) => {
                      setRendUnidade(e.target.value as UnidadeMedida);
                      setRendimentoDeAntes(false);
                      setEstimado(false);
                      mexeu("rendimento");
                    }}
                  >
                    {pergunta.unidades.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <span className="text-sm text-muted">unidades</span>
                )}
              </div>
              {aviso("rendimento", (v) => mudarRendimento(numeroParaCampo(v)))}
              {estimado && rendimento && <p className="mt-1 text-xs font-medium text-warn">Peso estimado. Quando puder, pese e troque.</p>}
              {rendimentoDeAntes && !estimado && compra.quantidade !== inicial?.compra.quantidade && rendimento && (
                <p className="mt-1 text-xs text-muted">Pela mesma proporção de antes. Se mediu agora, troque.</p>
              )}
              {estimativa && !estimado && (
                <button
                  type="button"
                  onClick={() => {
                    setRendimento(numeroParaCampo(estimativa.total));
                    setRendUnidade("g");
                    setRendimentoDeAntes(false);
                    setEstimado(true);
                    mexeu("rendimento");
                  }}
                  className="mt-2 block text-left text-xs font-semibold text-brand underline"
                >
                  Sem balança? Usar média: {textoNumero(estimativa.gramas)} g por {estimativa.item} sem casca (estimativa, pode mudar)
                </button>
              )}
            </div>
          )}

          {itens === "falhou" && (
            <div className="rounded-lg bg-warn-soft px-3 py-2 text-xs text-ink sm:col-span-2" role="alert">
              {t(TEXTO_USO_DESCONHECIDO)}{" "}
              <button
                type="button"
                className="font-semibold text-brand underline"
                onClick={async () => {
                  setItens("carregando");
                  setItens(await buscarItens());
                }}
              >
                Tentar de novo
              </button>
            </div>
          )}

          {mostrarCopos && uso && (
            <div className="rounded-xl bg-surface p-3 ring-1 ring-line sm:col-span-2">
              <p className="text-sm font-semibold text-ink">{t("Quanto vai em cada {copo}?")}</p>
              <p className="mb-2 text-xs text-muted">
                {mudouMedida
                  ? `Este ingrediente passa a ser medido em ${NOME_USO[uso]}. ${t("Confira cada {copo}.")}`
                  : t("Tem quantidade que parece errada. O ingrediente e {os|as} {copos} são salvos juntos.")}
              </p>
              <ul className="space-y-2">
                {itens.map((i) => {
                  const valor = numero(campoDoCopo(i));
                  const alerta = valor
                    ? conferirItem(
                        { nomeInsumo: nome, categoria, unidadeInsumo: uso, quantidade: valor },
                        { tamanhoMl: i.tamanhoMl, nicho: v.nicho }
                      )[0]
                    : undefined;
                  const trocar = (t: string) => {
                    setNoCopo((m) => ({ ...m, [i.id]: t }));
                    mexeu(i.id);
                  };
                  return (
                    <li key={i.id}>
                      <div className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 truncate text-sm text-ink">{i.copo}</span>
                        <Input
                          aria-label={`${t("Quanto vai n{o|a}")} ${i.copo}`}
                          inputMode="decimal"
                          className="w-24"
                          value={campoDoCopo(i)}
                          onChange={(e) => trocar(e.target.value)}
                        />
                        <span className="w-6 text-sm text-muted">{uso}</span>
                      </div>
                      {aviso(i.id, (v) => trocar(numeroParaCampo(v)))}
                      {alerta && (
                        <p className="mt-1 text-xs font-medium text-warn">
                          {alerta.mensagem}{" "}
                          {alerta.sugestao !== undefined && (
                            <button
                              type="button"
                              className="font-semibold text-brand underline"
                              onClick={() => trocar(numeroParaCampo(arredondar(alerta.sugestao!)))}
                            >
                              Usar {textoNumero(arredondar(alerta.sugestao))} {uso}
                            </button>
                          )}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {erro && (
            <p className="text-sm font-medium text-loss sm:col-span-2" role="alert">
              {erro}
            </p>
          )}

          {!conferencia && (
            <div className="flex items-center gap-2 sm:col-span-2">
              <Botao type="submit">
                <span className="flex items-center gap-1">
                  {!original && <Plus size={15} />} Ver a conta
                </span>
              </Botao>
              {original && (
                <Botao type="button" variante="secundario" onClick={onCancelar}>
                  Cancelar
                </Botao>
              )}
            </div>
          )}
        </fieldset>
      </form>

      {conferencia && resumo && (
        <div ref={painel} className="mt-4 rounded-xl bg-surface p-4 ring-1 ring-line" role="status">
          <p className="text-sm text-ink">
            Você comprou <strong>{resumo.comprou}</strong> por <strong>{resumo.preco}</strong>.
            {resumo.rendeu && (
              <>
                {" "}
                Dá para usar <strong>{resumo.rendeu}</strong>
                {resumo.estimado && " (estimativa)"}.
              </>
            )}
          </p>
          <p className="mt-1 text-sm text-ink">
            {resumo.divisao} = <strong className="text-brand-deep">{resumo.resultado}</strong>.
            {resumo.porcao && (
              <>
                {" "}
                Uma porção de {resumo.porcao.quantidade} custa <strong>{resumo.porcao.custo}</strong>.
              </>
            )}
          </p>
          {conferencia.copos.length > 0 && (
            <p className="mt-1 text-xs text-muted">
              {t("N{os|as} {copos}")}: {conferencia.copos.map((x) => `${x.nome}, ${x.texto}`).join(" · ")}.
            </p>
          )}
          {impacto?.(conferencia.linha, conferencia.itens)}
          {pendentes.length > 0 && (
            <ul className="mt-3 space-y-1.5">
              {pendentes.map((a, k) => (
                <li key={`${a.chave}-${k}`} className="flex gap-2 rounded-lg bg-warn-soft px-3 py-2 text-xs text-ink">
                  <TriangleAlert size={14} className="mt-0.5 shrink-0 text-warn" />
                  <span>{a.mensagem}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-sm font-semibold text-ink">Está correto?</p>
          <div className="mt-2 flex items-center gap-2">
            <Botao type="button" disabled={salvando} onClick={() => void gravar()}>
              {salvando ? "Salvando…" : "Está certo"}
            </Botao>
            <Botao type="button" variante="secundario" disabled={salvando} onClick={() => setConferencia(null)}>
              Corrigir
            </Botao>
          </div>
        </div>
      )}
    </Card>
  );
}

function campoDe(n: number | null | undefined): string {
  return n === null || n === undefined ? "" : numeroParaCampo(Number(n));
}

/** Número digitado, ou null se ainda não serve. */
function numero(texto: string): number | null {
  const l = lerNumeroBR(texto);
  return l.ok && l.valor > 0 ? l.valor : null;
}
