"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { importarCardapioPadrao } from "@/lib/templates";
import { traduzErroBanco, type ErroBanco } from "@/lib/erros";

/**
 * Card de primeira vez. A barreira do lojista novo não é a conta — é
 * cadastrar catorze ingredientes num formulário vazio. Um botão monta o
 * cardápio inteiro com preços de exemplo, e ele só troca pelos dele.
 *
 * Aparece quando a conta não tem insumo OU não tem copo. Quem já cadastrou
 * as duas coisas nunca vê este card.
 */
export function CardCardapioPadrao({
  restauranteId,
  coposDepois = false,
  onPronto,
}: {
  restauranteId: string;
  /** Conta que confere os ingredientes antes de ver os copos. */
  coposDepois?: boolean;
  onPronto: (mensagem: string) => void;
}) {
  const [importando, setImportando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function importar() {
    setErro(null);
    setImportando(true);
    try {
      const r = await importarCardapioPadrao(supabase, restauranteId);

      if (r.fichasCriadas === 0 && r.insumosCriados === 0) {
        onPronto("Seu cardápio padrão já estava montado. Nada foi duplicado.");
        return;
      }

      if (coposDepois) {
        onPronto("Pronto. Agora confira o preço de cada ingrediente. Os copos aparecem quando você terminar.");
        return;
      }

      const partes: string[] = [];
      if (r.insumosCriados > 0) {
        partes.push(
          r.insumosCriados === 1 ? "1 ingrediente" : `${r.insumosCriados} ingredientes`
        );
      }
      if (r.fichasCriadas > 0) {
        partes.push(r.fichasCriadas === 1 ? "1 copo" : `${r.fichasCriadas} copos`);
      }
      onPronto(
        `Pronto: ${partes.join(" e ")} criados. Agora troque os preços pelos da sua última compra.`
      );
    } catch (e) {
      console.error("[cardápio padrão] falhou:", e);
      setErro(traduzErroBanco(e as ErroBanco, "montar o cardápio padrão"));
    } finally {
      setImportando(false);
    }
  }

  return (
    <div className="mb-6 overflow-hidden rounded-2xl bg-brand-deep text-white">
      <div className="p-5">
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-accent">
          <Sparkles size={14} /> Primeira vez aqui?
        </p>
        <h2 className="mt-2 text-lg font-extrabold">Comece com o cardápio padrão</h2>
        <p className="mt-2 text-sm leading-relaxed text-white/80">
          Ingredientes, embalagens e os copos de 300 ml a 1 litro já montados, com os
          adicionais grátis configurados. Você só troca os preços.
        </p>

        {erro && (
          <p className="mt-3 rounded-lg bg-loss/20 px-3 py-2 text-sm font-medium text-white">
            {erro}
          </p>
        )}

        <button
          onClick={importar}
          disabled={importando}
          className="mt-4 w-full rounded-lg bg-accent px-4 py-3 text-sm font-bold text-brand-deep transition-opacity hover:opacity-90 disabled:opacity-60 sm:w-auto"
        >
          {importando ? "Montando seu cardápio…" : "Usar o cardápio padrão"}
        </button>

        <p className="mt-3 text-xs text-white/60">
          Os preços vêm de exemplo e ficam marcados até você trocar. Nada do que você já
          cadastrou é alterado.
        </p>
      </div>
    </div>
  );
}
