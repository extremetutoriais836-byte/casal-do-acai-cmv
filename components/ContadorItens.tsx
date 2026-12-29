"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { limitarItens, MAX_ITENS } from "@/lib/progresso";

/** − 10 +, com o número também digitável (para quem tem 80 itens). */
export function ContadorItens({
  valor,
  onChange,
  minimo = 1,
  grande = false,
}: {
  valor: number;
  onChange: (n: number) => void;
  minimo?: number;
  grande?: boolean;
}) {
  // Enquanto digita, o campo mostra o texto como está: com 7 já escolhidos,
  // o "1" de "10" não pode virar 7 no meio do caminho.
  const [texto, setTexto] = useState<string | null>(null);
  const botao = `flex shrink-0 items-center justify-center rounded-full bg-line/70 text-brand-deep hover:bg-line disabled:opacity-40 ${
    grande ? "h-12 w-12" : "h-9 w-9"
  }`;
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        aria-label="Menos um"
        disabled={valor <= Math.max(1, minimo)}
        onClick={() => onChange(limitarItens(valor - 1, minimo))}
        className={botao}
      >
        <Minus size={grande ? 20 : 16} />
      </button>
      <input
        aria-label="Quantos itens"
        inputMode="numeric"
        value={texto ?? valor}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const t = e.target.value.replace(/\D/g, "").slice(0, 3);
          setTexto(t);
          onChange(limitarItens(Number(t), minimo));
        }}
        onBlur={() => setTexto(null)}
        className={`rounded-lg border border-line bg-surface text-center font-extrabold text-brand-deep outline-none focus:border-brand focus:ring-2 focus:ring-brand/20 ${
          grande ? "h-14 w-24 text-3xl" : "h-9 w-16 text-base"
        }`}
      />
      <button
        type="button"
        aria-label="Mais um"
        disabled={valor >= MAX_ITENS}
        onClick={() => onChange(limitarItens(valor + 1, minimo))}
        className={botao}
      >
        <Plus size={grande ? 20 : 16} />
      </button>
    </div>
  );
}
