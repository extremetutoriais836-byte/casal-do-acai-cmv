"use client";

import { useState } from "react";
import { AvisoNumero } from "@/components/AvisoNumero";
import { Input } from "@/components/ui";
import { lerNumeroBR, numeroParaCampo, type LeituraNumero } from "@/lib/numero";

/** Campo numérico que salva ao sair do campo ou com Enter. */
export function CampoNumero({
  inicial,
  prefixo,
  sufixo,
  placeholder,
  inteiro = false,
  rotuloAria,
  ocupado,
  largura = "w-36",
  vazio = "zero",
  validar,
  onSalvar,
}: {
  inicial: number | null;
  prefixo?: string;
  sufixo?: string;
  placeholder: string;
  inteiro?: boolean;
  rotuloAria: string;
  ocupado: boolean;
  largura?: string;
  /** Campo apagado: grava zero ("não informado") ou volta ao que estava. */
  vazio?: "zero" | "volta";
  /** Mensagem quando o número não serve; null = pode gravar. */
  validar?: (n: number) => string | null;
  onSalvar: (valor: number) => Promise<boolean>;
}) {
  const [valor, setValor] = useState(() =>
    inicial === null || inicial === undefined ? "" : String(inicial).replace(".", ",")
  );
  const [falha, setFalha] = useState<Extract<LeituraNumero, { ok: false }> | null>(null);
  const [recusa, setRecusa] = useState<string | null>(null);

  async function salvar() {
    const texto = valor.trim();
    // Campo apagado = "não informado", que é diferente de zero.
    if (texto === "") {
      if (inicial === null) return;
      if (vazio === "volta") setValor(numeroParaCampo(inicial));
      else await onSalvar(0);
      return;
    }
    const r = lerNumeroBR(texto);
    if (!r.ok) {
      setFalha(r);
      return;
    }
    await gravar(r.valor);
  }

  async function gravar(n: number) {
    setFalha(null);
    const final = inteiro ? Math.trunc(n) : n;
    const motivo = validar?.(final) ?? null;
    setRecusa(motivo);
    if (motivo) return;
    if (inicial !== null && Math.abs(final - inicial) < 0.005) return;
    await onSalvar(final);
  }

  return (
    <div>
    <div className="flex items-center gap-2">
      {prefixo && <span className="text-sm font-semibold text-muted">{prefixo}</span>}
      <Input
        inputMode={inteiro ? "numeric" : "decimal"}
        className={largura}
        value={valor}
        disabled={ocupado}
        placeholder={placeholder}
        aria-label={rotuloAria}
        onChange={(e) => {
          setValor(e.target.value);
          setFalha(null);
          setRecusa(null);
        }}
        onBlur={() => void salvar()}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        }}
      />
      {sufixo && <span className="text-sm text-muted">{sufixo}</span>}
      {ocupado && <span className="text-xs text-muted">salvando…</span>}
    </div>
    {recusa && <p className="mt-1 text-xs font-medium text-loss">{recusa}</p>}
    <AvisoNumero
      falha={falha}
      onEscolher={(v) => {
        setValor(numeroParaCampo(v));
        void gravar(v);
      }}
    />
    </div>
  );
}
