"use client";

import { useEffect, useRef } from "react";
import { Check, X } from "lucide-react";

/**
 * Aviso curto de "deu certo". Fica no rodapé no celular e no canto no
 * desktop, some sozinho e pode ser fechado. Não bloqueia nada — é só
 * confirmação de uma ação que o lojista acabou de fazer.
 */
export function Toast({
  mensagem,
  onFechar,
  segundos = 8,
}: {
  mensagem: string | null;
  onFechar: () => void;
  segundos?: number;
}) {
  // A tela redesenha a cada toque: sem isto, o tempo recomeçaria sempre e o
  // aviso ficaria em cima do botão de continuar.
  const fechar = useRef(onFechar);
  useEffect(() => {
    fechar.current = onFechar;
  });
  useEffect(() => {
    if (!mensagem) return;
    const t = setTimeout(() => fechar.current(), segundos * 1000);
    return () => clearTimeout(t);
  }, [mensagem, segundos]);

  if (!mensagem) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-md sm:left-auto sm:right-4 sm:mx-0"
    >
      <div className="flex items-start gap-3 rounded-xl border border-profit/30 bg-profit-soft px-4 py-3 shadow-lg">
        <span className="mt-0.5 shrink-0 rounded-full bg-profit p-1 text-white">
          <Check size={12} strokeWidth={3} />
        </span>
        <p className="flex-1 text-sm font-medium text-ink">{mensagem}</p>
        <button
          onClick={onFechar}
          aria-label="Fechar aviso"
          className="shrink-0 rounded p-1 text-muted hover:bg-black/5 hover:text-ink"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
}
