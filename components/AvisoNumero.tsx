"use client";

import type { LeituraNumero } from "@/lib/numero";
import { textoNumero } from "@/lib/numero";

type Falha = Extract<LeituraNumero, { ok: false }>;

/**
 * O que a tela diz quando um número digitado não serve. Se ele tem duas
 * leituras ("1.500"), pergunta com um botão para cada uma — a pessoa escolhe
 * e o campo segue com o valor certo.
 */
export function AvisoNumero({
  falha,
  onEscolher,
}: {
  falha: Falha | null;
  onEscolher?: (valor: number) => void;
}) {
  if (!falha) return null;
  if (falha.motivo === "ambiguo" && onEscolher) {
    return (
      <div className="mt-1.5 rounded-lg bg-warn-soft px-3 py-2 text-xs text-ink ring-1 ring-warn/30" role="alert">
        <p className="font-medium">{falha.mensagem}</p>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {falha.opcoes.map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => onEscolher(v)}
              className="rounded-md bg-card px-2.5 py-1 font-semibold text-brand ring-1 ring-line hover:bg-brand/5"
            >
              {textoNumero(v)}
            </button>
          ))}
        </div>
      </div>
    );
  }
  return (
    <p className="mt-1 text-xs font-medium text-loss" role="alert">
      {falha.mensagem}
    </p>
  );
}
