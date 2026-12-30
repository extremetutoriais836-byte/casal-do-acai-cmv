"use client";

import { useState } from "react";
import { AvisoNumero } from "@/components/AvisoNumero";
import { useVocab } from "@/components/AppContext";
import { Input } from "@/components/ui";
import type { ResultadoCopo } from "@/lib/calculo";
import { lerNumeroBR, numeroParaCampo, type LeituraNumero } from "@/lib/numero";

/** Lucro só deste copo, diferente do lucro da loja. */
export function MetaDoCopo({
  r,
  metaDaLoja,
  onSalvar,
  onCancelar,
}: {
  r: ResultadoCopo;
  metaDaLoja: number;
  onSalvar: (valor: number | null) => Promise<void>;
  onCancelar: () => void;
}) {
  const { t } = useVocab();
  const [valor, setValor] = useState(() => String(r.metaLucro).replace(".", ","));
  const [falha, setFalha] = useState<Extract<LeituraNumero, { ok: false }> | null>(null);

  return (
    <div className="mt-3 rounded-xl border border-brand/30 bg-surface p-3">
      <p className="text-xs font-semibold text-ink">Quanto você quer que sobre só {t("n{o|a}")} {r.nome}?</p>
      <p className="mt-0.5 text-xs text-muted">
        R$ {String(metaDaLoja).replace(".", ",")} {t("{metaDiferente}")}.
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-muted">R$</span>
        <Input
          inputMode="decimal"
          className="w-24"
          value={valor}
          onChange={(e) => {
            setValor(e.target.value);
            setFalha(null);
          }}
          aria-label={`${t("Quanto sobra n{o|a}")} ${r.nome}`}
        />
        <button
          onClick={() => {
            const l = lerNumeroBR(valor);
            if (!l.ok) {
              setFalha(l);
              return;
            }
            void onSalvar(l.valor);
          }}
          className="rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white hover:bg-brand-vivid"
        >
          Salvar
        </button>
        {r.metaPropria && (
          <button
            onClick={() => void onSalvar(null)}
            className="text-xs font-medium text-muted underline hover:text-ink"
          >
            usar o mesmo da loja
          </button>
        )}
        <button
          onClick={onCancelar}
          className="text-xs font-medium text-muted underline hover:text-ink"
        >
          cancelar
        </button>
      </div>
      <div>
        <AvisoNumero
          falha={falha}
          onEscolher={(v) => {
            setValor(numeroParaCampo(v));
            setFalha(null);
            void onSalvar(v);
          }}
        />
      </div>
    </div>
  );
}
