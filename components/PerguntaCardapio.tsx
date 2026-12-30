"use client";

import { useState } from "react";
import { Check, Plus, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useApp, useVocab } from "@/components/AppContext";
import { ContadorItens } from "@/components/ContadorItens";
import { Botao, Input } from "@/components/ui";
import { normalizarNome } from "@/lib/categorias";
import { traduzErroBanco } from "@/lib/erros";
import { acrescentarPlanejados } from "@/lib/planejados";
import { lerRascunho, limitarItens, MAX_ITENS, type Rascunho } from "@/lib/progresso";

/**
 * Primeira tela da conta nova: quantos itens tem no cardápio e quais são.
 * O que já foi tocado fica guardado no aparelho a cada toque: fechar o app
 * no meio não perde a resposta. Só vai para o banco no "Continuar".
 */
export function PerguntaCardapio({ restauranteId }: { restauranteId: string }) {
  const { definirItensCardapio } = useApp();
  const { v } = useVocab();
  const chave = `cardapio-rascunho-${restauranteId}`;
  const [r, setR] = useState<Rascunho>(() => {
    try {
      return lerRascunho(localStorage.getItem(chave));
    } catch {
      return lerRascunho(null);
    }
  });
  const [outro, setOutro] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  function mudar(novo: Rascunho) {
    setR(novo);
    setErro(null);
    try {
      localStorage.setItem(chave, JSON.stringify(novo));
    } catch {
      // Navegador sem armazenamento: segue só na memória.
    }
  }

  const tem = (nome: string) => r.nomes.some((n) => normalizarNome(n) === normalizarNome(nome));

  function alternar(nome: string) {
    const nomes = tem(nome) ? r.nomes.filter((n) => normalizarNome(n) !== normalizarNome(nome)) : [...r.nomes, nome];
    if (nomes.length > MAX_ITENS) return;
    mudar({ nomes, numero: limitarItens(r.numero, nomes.length) });
  }

  function incluirOutro() {
    const nome = (outro ?? "").trim().replace(/\s+/g, " ");
    if (!nome) return setErro("Escreva o nome do item.");
    if (nome.length > 60) return setErro("Nome muito longo (até 60 letras).");
    if (tem(nome)) return setErro("Esse já está na lista.");
    alternar(nome);
    setOutro(null);
  }

  async function continuar() {
    // Escreveu um nome e não tocou em "Incluir": inclui, em vez de perder.
    if (outro?.trim()) return incluirOutro();
    setErro(null);
    setSalvando(true);
    try {
      // Primeiro a lista, depois o número: é o número que encerra a pergunta.
      await acrescentarPlanejados(supabase, restauranteId, r.nomes);
    } catch (e) {
      console.error("[cardapio] lista:", e);
      setErro(traduzErroBanco(e as never, "salvar seus itens"));
      setSalvando(false);
      return;
    }
    const falha = await definirItensCardapio(r.numero);
    if (falha) {
      setErro(falha);
      setSalvando(false);
      return;
    }
    try {
      localStorage.removeItem(chave);
    } catch {
      // Sem armazenamento, nada a limpar.
    }
  }

  const extras = r.nomes.filter((n) => !v.sugestoes.some((s) => normalizarNome(s) === normalizarNome(n)));
  const faltam = r.numero - r.nomes.length;

  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-line bg-card p-6">
      <h1 className="text-2xl font-extrabold leading-tight text-brand-deep">Quantos itens você tem no cardápio?</h1>
      <p className="mt-2 text-sm text-muted">
        {v.conte} O app mostra o que falta até ter o preço de todos. Dá para mudar depois.
      </p>
      <div className="mt-5 flex justify-center">
        <ContadorItens grande valor={r.numero} minimo={r.nomes.length} onChange={(numero) => mudar({ ...r, numero })} />
      </div>

      <h2 className="mt-8 text-base font-bold text-ink">Quais são eles?</h2>
      <p className="mt-0.5 text-xs text-muted">{v.sugestoes.length > 0 ? "Toque nos que você vende." : "Toque em “Outro” e escreva o nome de cada um."}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {[...v.sugestoes, ...extras].map((nome) => {
          const ligado = tem(nome);
          return (
            <button
              key={nome}
              type="button"
              aria-pressed={ligado}
              onClick={() => alternar(nome)}
              className={`flex max-w-full items-center gap-1 rounded-full px-4 py-2 text-sm font-semibold ring-1 ${
                ligado ? "bg-brand text-white ring-brand" : "bg-surface text-ink ring-line hover:bg-line/50"
              }`}
            >
              {ligado && <Check size={14} className="shrink-0" />}
              <span className="truncate">{nome}</span>
            </button>
          );
        })}
        {outro === null && (
          <button
            type="button"
            onClick={() => setOutro("")}
            className="flex items-center gap-1 rounded-full border border-dashed border-line px-4 py-2 text-sm font-semibold text-brand"
          >
            <Plus size={14} /> Outro
          </button>
        )}
      </div>
      {outro !== null && (
        <form
          className="mt-3 flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            incluirOutro();
          }}
        >
          <Input autoFocus aria-label="Nome do item" className="w-auto min-w-0 flex-1" value={outro} onChange={(e) => setOutro(e.target.value)} placeholder={`Ex: ${v.exemploItem}`} />
          <Botao type="submit">Incluir</Botao>
          <button type="button" aria-label="Cancelar" onClick={() => setOutro(null)} className="rounded-lg p-2 text-muted hover:bg-line/60">
            <X size={16} />
          </button>
        </form>
      )}
      <p className="mt-3 text-xs text-muted">
        {faltam > 0
          ? `${faltam === 1 ? "1 item fica" : `${faltam} itens ficam`} sem nome por enquanto. Você dá o nome quando montar.`
          : "Todos com nome."}
      </p>

      {erro && (
        <p className="mt-3 text-sm font-medium text-loss" role="alert">
          {erro}
        </p>
      )}
      <Botao className="mt-5 w-full !py-3 text-base" disabled={salvando} onClick={() => void continuar()}>
        {salvando ? "Salvando…" : "Continuar"}
      </Botao>
    </div>
  );
}

/** Faixa para quem já usava o app: pergunta o número uma vez, sem travar nada. */
export function FaixaCardapio() {
  const { definirItensCardapio, adiarItensCardapio, contadores } = useApp();
  const [numero, setNumero] = useState(() => limitarItens(contadores.fichas));
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function executar(acao: () => Promise<string | null>) {
    setErro(null);
    setSalvando(true);
    const falha = await acao();
    // Deu certo: a faixa some sozinha.
    if (falha) {
      setErro(falha);
      setSalvando(false);
    }
  }

  return (
    <div className="mb-6 rounded-2xl border border-brand/30 bg-card p-4">
      <p className="text-sm font-bold text-ink">Quantos itens você tem no cardápio?</p>
      <p className="mt-0.5 text-xs text-muted">Assim o app mostra quantos já têm preço e quais faltam. Nada do que você já fez muda.</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <ContadorItens valor={numero} onChange={setNumero} />
        <Botao disabled={salvando} onClick={() => void executar(() => definirItensCardapio(numero))}>
          {salvando ? "Salvando…" : "Salvar"}
        </Botao>
        <button
          type="button"
          disabled={salvando}
          onClick={() => void executar(adiarItensCardapio)}
          className="text-sm font-medium text-muted underline hover:text-ink"
        >
          Agora não
        </button>
      </div>
      {erro && (
        <p className="mt-2 text-sm font-medium text-loss" role="alert">
          {erro}
        </p>
      )}
    </div>
  );
}
