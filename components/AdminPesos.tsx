"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { Botao, Input } from "@/components/ui";
import { mesclarPesos, type PesoMedio } from "@/lib/compra";
import { lerNumeroBR, numeroParaCampo } from "@/lib/numero";

/**
 * Pesos médios de fruta sem casca (config_app.pesos_medios). Aparecem para
 * quem comprou por unidade e não tem balança, sempre como estimativa.
 */
export function AdminPesos({
  inicial,
  onSalvar,
}: {
  inicial: PesoMedio[];
  onSalvar: (pesos: PesoMedio[]) => Promise<boolean>;
}) {
  const [linhas, setLinhas] = useState(() => inicial.map((p) => ({ item: p.item, gramas: numeroParaCampo(p.gramas) })));
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  function trocar(k: number, campo: "item" | "gramas", v: string) {
    setAviso(null);
    setLinhas(linhas.map((l, i) => (i === k ? { ...l, [campo]: v } : l)));
  }

  async function salvar() {
    setAviso(null);
    const lidas: PesoMedio[] = [];
    for (const l of linhas) {
      if (!l.item.trim() && !l.gramas.trim()) continue;
      const g = lerNumeroBR(l.gramas);
      if (!l.item.trim() || !g.ok || g.valor <= 0) {
        setErro(`${l.item.trim() || "Linha sem nome"}: preencha a fruta e o peso em gramas.`);
        return;
      }
      lidas.push({ item: l.item, gramas: g.valor });
    }
    const pesos = mesclarPesos(lidas);
    if (pesos.length < lidas.length) {
      setErro("Tem fruta repetida na lista.");
      return;
    }
    setErro(null);
    if (await onSalvar(pesos)) setAviso("Pesos salvos.");
    else setErro("Não foi possível salvar. Tente de novo.");
  }

  return (
    <div>
      <p className="mb-1 mt-6 text-sm font-semibold text-brand-deep">Peso médio das frutas, sem casca</p>
      <p className="mb-3 text-xs text-muted">
        Gramas de uma unidade. O app oferece como estimativa a quem comprou por unidade ou dúzia. Fruta fora da
        lista: o app pede para pesar. Quem já salvou não muda.
      </p>
      <ul className="space-y-2">
        {linhas.map((l, k) => (
          <li key={k} className="flex items-center gap-2">
            <Input aria-label="Fruta" className="w-36" value={l.item} onChange={(e) => trocar(k, "item", e.target.value)} />
            <Input
              aria-label={`Gramas de ${l.item || "nova fruta"}`}
              inputMode="decimal"
              className="w-20"
              value={l.gramas}
              onChange={(e) => trocar(k, "gramas", e.target.value)}
            />
            <span className="text-sm text-muted">g</span>
            <button
              type="button"
              aria-label={`Tirar ${l.item || "linha"}`}
              onClick={() => setLinhas(linhas.filter((_, i) => i !== k))}
              className="rounded-lg p-2 text-muted hover:text-loss"
            >
              <X size={16} />
            </button>
          </li>
        ))}
      </ul>
      {erro && <p className="mt-2 text-sm font-medium text-loss">{erro}</p>}
      {aviso && <p className="mt-2 text-sm font-medium text-profit">{aviso}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Botao variante="secundario" onClick={() => void salvar()}>
          Salvar pesos
        </Botao>
        <Botao variante="secundario" onClick={() => setLinhas([...linhas, { item: "", gramas: "" }])}>
          Acrescentar fruta
        </Botao>
      </div>
    </div>
  );
}
