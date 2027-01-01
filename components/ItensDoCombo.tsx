"use client";

import { useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { useVocab } from "@/components/AppContext";
import { AvisoNumero } from "@/components/AvisoNumero";
import { Botao, Input, Rotulo, Select } from "@/components/ui";
import type { LinhaItem } from "@/lib/calculo";
import type { FichaRow } from "@/lib/cardapio";
import { brl } from "@/lib/format";
import { lerNumeroBR, numeroParaCampo, type LeituraNumero } from "@/lib/numero";

type Falha = Extract<LeituraNumero, { ok: false }>;

function lerQuantidade(texto: string): { ok: true; valor: number } | Falha {
  const l = lerNumeroBR(texto);
  if (!l.ok) return l;
  return l.valor > 0 && l.valor <= 100 ? l : { ok: false, motivo: "texto", mensagem: "De 1 a 100." };
}

/** Combo: outros itens do cardápio que vão junto, com o custo deles sempre atual. */
export function ItensDoCombo({
  linhas,
  opcoes,
  maisCaro,
  onRegra,
  onJuntar,
  onQuantidade,
  onRemover,
}: {
  /** As linhas de combo, já calculadas pelo motor. */
  linhas: LinhaItem[];
  /** Itens que ainda podem entrar. */
  opcoes: FichaRow[];
  /** Meio a meio: os itens são sabores e só o mais caro conta. */
  maisCaro: boolean;
  /** Trocar entre combo e meio a meio; ausente = esta loja não usa. */
  onRegra?: (maisCaro: boolean) => Promise<boolean>;
  onJuntar: (produtoId: string, quantidade: number) => Promise<boolean>;
  onQuantidade: (linhaId: string, quantidade: number) => Promise<boolean>;
  onRemover: (linhaId: string) => Promise<boolean>;
}) {
  const { t } = useVocab();
  const [aberto, setAberto] = useState(false);
  const [escolhido, setEscolhido] = useState("");
  const [quantidade, setQuantidade] = useState("1");
  const [falha, setFalha] = useState<Falha | null>(null);
  const [salvando, setSalvando] = useState(false);

  if (linhas.length === 0 && opcoes.length === 0) return null;

  async function juntar() {
    const l = lerQuantidade(quantidade);
    if (!l.ok) return setFalha(l);
    setSalvando(true);
    const ok = await onJuntar(escolhido, l.valor);
    setSalvando(false);
    if (!ok) return;
    setAberto(false);
    setEscolhido("");
    setQuantidade("1");
  }

  return (
    <div>
      {onRegra && (linhas.length > 0 || maisCaro) && (
        <div className="mt-4 border-t border-line pt-4">
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Como contar os itens juntos">
            {([false, true] as const).map((m) => (
              <button
                key={String(m)}
                type="button"
                role="radio"
                aria-checked={maisCaro === m}
                disabled={salvando}
                onClick={async () => {
                  if (m === maisCaro) return;
                  setSalvando(true);
                  await onRegra(m);
                  setSalvando(false);
                }}
                className={`rounded-full px-3 py-1.5 text-xs font-bold ring-1 disabled:opacity-60 ${maisCaro === m ? "bg-brand text-white ring-brand" : "bg-card text-ink ring-line"}`}
              >
                {m ? "Meio a meio" : "Combo (soma tudo)"}
              </button>
            ))}
          </div>
          {maisCaro && (
            <p className="mt-2 text-xs text-muted">
              Coloque os sabores que o cliente pode misturar. A gente conta o mais caro, para nenhuma mistura dar prejuízo.
            </p>
          )}
        </div>
      )}
      {linhas.length > 0 && (
        <ul className="divide-y divide-line border-t border-line">
          {linhas.map((l) => (
            <Linha key={`${l.insumoId}-${l.quantidade}`} l={l} sabor={maisCaro} onQuantidade={onQuantidade} onRemover={onRemover} />
          ))}
        </ul>
      )}
      {opcoes.length > 0 &&
        (aberto ? (
          <div className="mt-3 rounded-xl border border-brand/30 bg-surface p-3">
            <p className="mb-2 text-xs text-muted">
              {maisCaro ? "Cada sabor é uma pizza inteira do seu cardápio." : t("Para montar um combo. Se o custo d{o outro|a outra} {copo} mudar, aqui muda junto.")}
            </p>
            <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
              <label>
                <Rotulo>{maisCaro ? "Sabor" : "Item do cardápio"}</Rotulo>
                <Select value={escolhido} onChange={(e) => setEscolhido(e.target.value)}>
                  <option value="">Escolha…</option>
                  {opcoes.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.nome_prato}
                    </option>
                  ))}
                </Select>
              </label>
              <div className={maisCaro ? "hidden" : undefined}>
                <label>
                  <Rotulo>Quantos vão</Rotulo>
                  <Input
                    inputMode="decimal"
                    className="w-20"
                    value={quantidade}
                    onChange={(e) => {
                      setQuantidade(e.target.value);
                      setFalha(null);
                    }}
                  />
                </label>
                <AvisoNumero falha={falha} />
              </div>
              <div className="flex items-end gap-2">
                <Botao disabled={salvando || !escolhido} onClick={() => void juntar()}>
                  {salvando ? "Salvando…" : "Juntar"}
                </Botao>
                <button type="button" aria-label="Cancelar" onClick={() => setAberto(false)} className="rounded-lg p-2 text-muted hover:bg-line/60">
                  <X size={16} />
                </button>
              </div>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setAberto(true)} className="mt-3 flex items-center gap-1 text-sm font-semibold text-brand hover:text-brand-vivid">
            <Plus size={15} /> {maisCaro ? "Colocar um sabor" : "Juntar outro item (combo)"}
          </button>
        ))}
    </div>
  );
}

function Linha({
  l,
  sabor,
  onQuantidade,
  onRemover,
}: {
  l: LinhaItem;
  sabor: boolean;
  onQuantidade: (linhaId: string, quantidade: number) => Promise<boolean>;
  onRemover: (linhaId: string) => Promise<boolean>;
}) {
  const [valor, setValor] = useState(() => numeroParaCampo(l.quantidade));
  const [falha, setFalha] = useState<Falha | null>(null);

  function salvar() {
    const q = lerQuantidade(valor);
    if (!q.ok) return setFalha(q);
    if (q.valor !== l.quantidade) void onQuantidade(l.insumoId, q.valor);
  }

  return (
    <li className={`py-3 ${sabor && !l.contado ? "opacity-60" : ""}`}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="flex min-w-0 items-center gap-2 text-sm font-medium text-ink">
          <span className="truncate">{l.nome}</span>
          {sabor && l.contado && <span className="shrink-0 rounded-full bg-warn-soft px-2 py-0.5 text-[10px] font-bold uppercase text-warn">na conta</span>}
        </p>
        <p className="shrink-0 text-sm font-bold text-brand-deep">{brl(l.custo)}</p>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <Input
          inputMode="decimal"
          className={`w-24 text-right ${sabor ? "hidden" : ""}`}
          value={valor}
          aria-label={`Quantos vão de ${l.nome}`}
          onChange={(e) => {
            setValor(e.target.value);
            setFalha(null);
          }}
          onBlur={salvar}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          }}
        />
        <span className="min-w-0 flex-1 truncate text-xs text-muted">{sabor ? "sabor" : "un · item do seu cardápio"}</span>
        <button
          type="button"
          onClick={() => void onRemover(l.insumoId)}
          aria-label={`Tirar ${l.nome} ${sabor ? "dos sabores" : "do combo"}`}
          className="shrink-0 rounded-lg p-2 text-muted hover:bg-loss-soft hover:text-loss"
        >
          <Trash2 size={15} />
        </button>
      </div>
      <AvisoNumero falha={falha} />
    </li>
  );
}
