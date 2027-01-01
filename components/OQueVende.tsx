"use client";

import { useState } from "react";
import { useApp, useVocab } from "@/components/AppContext";
import { Card } from "@/components/ui";
import type { Nicho } from "@/lib/categorias";
import { NICHOS, VOCABULARIOS } from "@/lib/vocabulario";

/** Açaí · Hambúrguer · Marmita · Pizza · Outro. */
export function EscolhaNicho({
  valor,
  ocupado = false,
  onEscolher,
}: {
  valor: Nicho | null;
  ocupado?: boolean;
  onEscolher: (n: Nicho) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="O que você vende?">
      {NICHOS.map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={valor === n}
          disabled={ocupado}
          onClick={() => onEscolher(n)}
          className={`rounded-full px-4 py-2 text-sm font-semibold ring-1 disabled:opacity-60 ${
            valor === n ? "bg-brand text-white ring-brand" : "bg-surface text-ink ring-line hover:bg-line/50"
          }`}
        >
          {VOCABULARIOS[n].opcao}
        </button>
      ))}
    </div>
  );
}

function useTrocaDeNicho() {
  const { definirNicho } = useApp();
  const { v } = useVocab();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  async function trocar(n: Nicho) {
    if (n === v.nicho) return true;
    setErro(null);
    setOcupado(true);
    const falha = await definirNicho(n);
    setOcupado(false);
    setErro(falha);
    return falha === null;
  }
  return { v, ocupado, erro, trocar };
}

/** Em "Minha loja". Troca só as palavras e o cardápio modelo: nada cadastrado muda. */
export function OQueVende() {
  const { v, ocupado, erro, trocar } = useTrocaDeNicho();
  return (
    <Card>
      <h2 className="text-sm font-bold text-ink">O que você vende?</h2>
      <p className="mb-3 mt-1 text-xs text-muted">
        Vende mais de uma coisa? Escolha a principal. Mudar troca só as palavras do app: seus itens e preços continuam iguais.
      </p>
      <EscolhaNicho valor={v.nicho} ocupado={ocupado} onEscolher={(n) => void trocar(n)} />
      {erro && <p className="mt-2 text-sm font-medium text-loss" role="alert">{erro}</p>}
    </Card>
  );
}

/** Em "O que você compra", antes do primeiro item: quem marcou errado no cadastro corrige aqui. */
export function LinhaOQueVende() {
  const { v, ocupado, erro, trocar } = useTrocaDeNicho();
  const [aberto, setAberto] = useState(false);
  return (
    <div className="mb-4 text-sm text-ink">
      Você vende: <strong>{v.opcao}</strong>.{" "}
      <button type="button" aria-expanded={aberto} onClick={() => setAberto((x) => !x)} className="font-semibold text-brand underline">
        Trocar
      </button>
      {aberto && (
        <div className="mt-3">
          <EscolhaNicho valor={v.nicho} ocupado={ocupado} onEscolher={async (n) => setAberto(!(await trocar(n)))} />
        </div>
      )}
      {erro && <p className="mt-2 font-medium text-loss" role="alert">{erro}</p>}
    </div>
  );
}
