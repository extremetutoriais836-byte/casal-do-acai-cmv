"use client";

import { useState } from "react";
import { Copy, X } from "lucide-react";
import { AvisoNumero } from "@/components/AvisoNumero";
import { Botao, Card, Input, Select } from "@/components/ui";
import { quantidadeArmazenada, quantidadeBase, type FichaRow, type InsumoRow } from "@/lib/cardapio";
import { unidadeDigitacao } from "@/lib/format";
import { lerNumeroBR, numeroParaCampo, textoNumero, type LeituraNumero } from "@/lib/numero";

type Falha = Extract<LeituraNumero, { ok: false }>;

export interface ItemCopiado {
  insumo_id: string;
  quantidade_utilizada: number;
  tipo: "base" | "adicional_gratis";
  quase_sempre: boolean;
}

/**
 * Copo vazio: traz os MESMOS ingredientes de outro copo e pede a quantidade
 * de cada um. Nada é estimado pela proporção — só mostra quanto ia no outro.
 */
export function CopiarItem({
  outros,
  insumoPorId,
  onCopiar,
}: {
  /** Copos com ingrediente, menos o atual. */
  outros: FichaRow[];
  insumoPorId: Map<string, InsumoRow>;
  onCopiar: (itens: ItemCopiado[], maxAdicionais: number) => Promise<boolean>;
}) {
  const [origemId, setOrigemId] = useState("");
  const [valores, setValores] = useState<Record<string, string>>({});
  const [fora, setFora] = useState<string[]>([]);
  const [max, setMax] = useState("");
  const [falhas, setFalhas] = useState<Record<string, Falha>>({});
  const [salvando, setSalvando] = useState(false);

  const origem = outros.find((f) => f.id === origemId) ?? null;
  const linhas = (origem?.itens ?? []).flatMap((i) => {
    const insumo = insumoPorId.get(i.insumo_id);
    return insumo && !fora.includes(i.id) ? [{ item: i, insumo }] : [];
  });
  const temAdicional = linhas.some((l) => l.item.tipo === "adicional_gratis");

  function escolher(id: string) {
    setOrigemId(id);
    setValores({});
    setFora([]);
    setMax("");
    setFalhas({});
  }

  function trocar(id: string, v: string) {
    setValores((m) => ({ ...m, [id]: v }));
    setFalhas((f) => Object.fromEntries(Object.entries(f).filter(([k]) => k !== id)));
  }

  async function salvar() {
    const f: Record<string, Falha> = {};
    const itens: ItemCopiado[] = [];
    for (const { item, insumo } of linhas) {
      const l = lerNumeroBR(valores[item.id] ?? "");
      if (!l.ok) f[item.id] = l.motivo === "vazio" ? texto("Quanto vai neste?") : l;
      else if (l.valor === 0) f[item.id] = texto("Se não vai neste, tire da lista.");
      else itens.push({ insumo_id: item.insumo_id, tipo: item.tipo, quase_sempre: item.quase_sempre ?? false, quantidade_utilizada: quantidadeArmazenada(l.valor, insumo.unidade_medida) });
    }
    const n = temAdicional ? Number(max) : 0;
    if (temAdicional && (max.trim() === "" || !Number.isInteger(n) || n < 0 || n > 10)) f.max = texto("De 0 a 10.");
    setFalhas(f);
    if (Object.keys(f).length > 0) return;
    setSalvando(true);
    await onCopiar(itens, n);
    setSalvando(false);
  }

  return (
    <Card className="border-brand/30">
      <label className="block">
        <span className="mb-1 flex items-center gap-1.5 text-sm font-bold text-ink">
          <Copy size={15} className="text-brand" /> Copiar de outro item
        </span>
        <span className="mb-2 block text-xs text-muted">Traz os mesmos ingredientes. Você só diz quanto vai de cada um neste.</span>
        <Select value={origemId} onChange={(e) => escolher(e.target.value)}>
          <option value="">Escolha…</option>
          {outros.map((f) => (
            <option key={f.id} value={f.id}>
              {f.nome_prato}
            </option>
          ))}
        </Select>
      </label>

      {origem && linhas.length > 0 && (
        <>
          <ul className="mt-3 divide-y divide-line">
            {linhas.map(({ item, insumo }) => {
              const u = unidadeDigitacao(insumo.unidade_medida);
              return (
                <li key={item.id} className="py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-ink">{insumo.nome}</span>
                      <span className="block text-xs text-muted">
                        {item.tipo === "adicional_gratis" ? "adicional grátis · " : ""}no outro: {textoNumero(Number(quantidadeBase(Number(item.quantidade_utilizada), insumo.unidade_medida).toFixed(3)))} {u}
                      </span>
                    </span>
                    <Input
                      aria-label={`Quanto vai de ${insumo.nome}`}
                      inputMode="decimal"
                      className="w-20 text-right"
                      value={valores[item.id] ?? ""}
                      onChange={(e) => trocar(item.id, e.target.value)}
                    />
                    <span className="w-6 text-xs text-muted">{u}</span>
                    <button
                      type="button"
                      aria-label={`${insumo.nome} não vai neste`}
                      onClick={() => setFora((x) => [...x, item.id])}
                      className="rounded-lg p-1.5 text-muted hover:text-loss"
                    >
                      <X size={15} />
                    </button>
                  </div>
                  <AvisoNumero falha={falhas[item.id] ?? null} onEscolher={(v) => trocar(item.id, numeroParaCampo(v))} />
                </li>
              );
            })}
          </ul>
          {temAdicional && (
            <div className="mt-2">
              <label className="flex flex-wrap items-center gap-2 text-sm text-ink">
                O cliente escolhe até
                <Input aria-label="Limite de adicionais grátis" inputMode="numeric" className="w-16 text-center" value={max} onChange={(e) => {
                  setMax(e.target.value);
                  setFalhas((f) => Object.fromEntries(Object.entries(f).filter(([k]) => k !== "max")));
                }} />
                adicionais grátis <span className="text-xs text-muted">(no outro: {origem.adicionais_gratis_max})</span>
              </label>
              <AvisoNumero falha={falhas.max ?? null} />
            </div>
          )}
          <Botao className="mt-3" disabled={salvando} onClick={() => void salvar()}>
            {salvando ? "Salvando…" : "Incluir ingredientes"}
          </Botao>
        </>
      )}
      {origem && linhas.length === 0 && <p className="mt-3 text-sm text-muted">Nada para copiar deste item.</p>}
    </Card>
  );
}

function texto(mensagem: string): Falha {
  return { ok: false, motivo: "texto", mensagem };
}
