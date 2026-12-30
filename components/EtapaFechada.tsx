"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Lock, TriangleAlert } from "lucide-react";
import { useApp, useVocab } from "@/components/AppContext";
import { traduzErroBanco } from "@/lib/erros";
import { supabase } from "@/lib/supabase";

/** No lugar das etapas 2, 3 e 4 enquanto os ingredientes não terminam. */
export function EtapaFechada() {
  const { t } = useVocab();
  return (
    <div className="mx-auto mt-6 max-w-md rounded-2xl border border-line bg-card p-8 text-center">
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-line/70 text-muted">
        <Lock size={22} />
      </span>
      <h1 className="mt-4 text-xl font-extrabold text-brand-deep">Termine os ingredientes primeiro</h1>
      <p className="mt-2 text-sm text-muted">
        {t(
          "Esta parte abre quando você conferir o preço de tudo o que usa. Assim o preço d{os|as} {copos} sai com os seus números, não com os de exemplo."
        )}
      </p>
      <Link
        href="/insumos"
        className="mt-5 flex items-center justify-center gap-2 rounded-xl bg-brand px-5 py-3 font-bold text-white hover:bg-brand-vivid"
      >
        Ir para os ingredientes <ArrowRight size={18} />
      </Link>
    </div>
  );
}

/** Porta de entrada da revisão, para quem está no celular e não vê o menu. */
export function FaixaRevisar({ quantos }: { quantos: number }) {
  return (
    <div className="mb-6 flex items-start gap-3 rounded-2xl border border-warn/30 bg-warn-soft p-4">
      <TriangleAlert size={18} className="mt-0.5 shrink-0 text-warn" />
      <p className="text-sm text-ink">
        {quantos === 1 ? "Uma coisa parece errada" : `${quantos} coisas parecem erradas`} no seu cadastro.{" "}
        <Link href="/revisar" className="font-semibold text-brand underline">
          Revisar
        </Link>
      </p>
    </div>
  );
}

/** Ninguém mexeu nos preços de compra há um mês: o custo pode ter envelhecido. */
export function FaixaPrecosAntigos({ dias }: { dias: number }) {
  const { restaurante, recarregarContadores } = useApp();
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function continuamIguais() {
    if (!restaurante) return;
    setSalvando(true);
    // Só anota a data; nenhum preço muda.
    const { error } = await supabase
      .from("insumos")
      .update({ conferido_em: new Date().toISOString() })
      .eq("restaurante_id", restaurante.id)
      .eq("oculto", false);
    if (error) {
      console.error("[preços antigos] não gravou:", error);
      setErro(traduzErroBanco(error, "salvar"));
    }
    await recarregarContadores();
    setSalvando(false);
  }

  return (
    <div className="mb-6 flex items-start gap-3 rounded-2xl border border-warn/30 bg-warn-soft p-4">
      <TriangleAlert size={18} className="mt-0.5 shrink-0 text-warn" />
      <div className="text-sm text-ink">
        <p>
          Faz <strong>{dias} dias</strong> que você não confere seus preços de compra.
        </p>
        <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
          <Link href="/insumos" className="font-semibold text-brand underline">
            Conferir agora
          </Link>
          <button type="button" disabled={salvando} onClick={() => void continuamIguais()} className="font-semibold text-brand underline disabled:opacity-60">
            {salvando ? "Salvando…" : "Continuam iguais"}
          </button>
        </p>
        {erro && <p className="mt-1 font-medium text-loss">{erro}</p>}
      </div>
    </div>
  );
}

/** Conta antiga: nada fecha, só avisa quantos preços ainda são de exemplo. */
export function FaixaExemplos({ quantos }: { quantos: number }) {
  return (
    <div className="mb-6 flex items-start gap-3 rounded-2xl border border-warn/30 bg-warn-soft p-4">
      <TriangleAlert size={18} className="mt-0.5 shrink-0 text-warn" />
      <p className="text-sm text-ink">
        Você tem <strong>{quantos === 1 ? "1 preço de exemplo" : `${quantos} preços de exemplo`}</strong>.{" "}
        <Link href="/insumos" className="font-semibold text-brand underline">
          Confira
        </Link>{" "}
        para o seu preço ficar certo.
      </p>
    </div>
  );
}
