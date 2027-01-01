"use client";

import { useEffect, useRef, useState } from "react";
import { brl } from "@/lib/format";

/**
 * A conta sendo feita, linha a linha: ingredientes, adicionais, folga e
 * aluguel somam o custo; o iFood leva a parte dele; sobra o lucro. Depois
 * recomeça. Só anima enquanto está na tela, e fica parada (completa) para
 * quem pediu menos movimento.
 */

const PASSO_MS = 650;
const PAUSA_MS = 3200;

/** Só números e textos prontos: o motor fica no servidor. */
export function DemoCalculadora({
  rotulo,
  linhas,
  custoTotal,
  taxa,
  taxaNoPreco,
  preco,
  sobra,
  custoDe,
  emCada,
}: {
  rotulo: string;
  linhas: { rotulo: string; valor: number }[];
  custoTotal: number;
  taxa: number;
  taxaNoPreco: number;
  preco: number;
  sobra: number;
  /** "Custo total do copo" */
  custoDe: string;
  /** "em cada copo" */
  emCada: string;
}) {
  const total = linhas.length + 3; // linhas + custo + taxa + resultado
  const ref = useRef<HTMLDivElement>(null);
  const [passo, setPasso] = useState(total);
  const [ativa, setAtiva] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const obs = new IntersectionObserver(([e]) => setAtiva(e.isIntersecting), { threshold: 0.3 });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (!ativa) return;
    const t = setTimeout(
      () => setPasso((p) => (p >= total ? 0 : p + 1)),
      passo >= total ? PAUSA_MS : PASSO_MS
    );
    return () => clearTimeout(t);
  }, [ativa, passo, total]);

  return (
    <div ref={ref} className="rounded-2xl border border-line bg-card p-5 shadow-sm">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
        {rotulo} · exemplo
      </p>
      <ul className="mt-3 min-h-[13.5rem] space-y-2 text-sm">
        {linhas.map((l, i) =>
          passo > i ? (
            <li key={l.rotulo} className="venda-linha flex justify-between gap-3">
              <span className="text-muted">{l.rotulo}</span>
              <span className="font-semibold tabular-nums text-ink">{brl(l.valor)}</span>
            </li>
          ) : (
            <li key={l.rotulo} className="h-5" aria-hidden />
          )
        )}
      </ul>

      <div className="mt-3 space-y-2 border-t border-line pt-3 text-sm">
        <Linha visivel={passo > linhas.length} rotulo={custoDe} valor={brl(custoTotal)} forte />
        <Linha
          visivel={passo > linhas.length + 1}
          rotulo={`O iFood fica com ${String(taxa).replace(".", ",")} %`}
          valor={`− ${brl(taxaNoPreco)}`}
          cor="text-loss"
        />
      </div>

      <div
        className={`mt-4 rounded-xl bg-brand-deep p-4 text-white transition-all duration-500 ${
          passo >= total ? "opacity-100" : "translate-y-1 opacity-0"
        }`}
      >
        <p className="text-xs text-white/70">Preço para o iFood</p>
        <p className="text-2xl font-extrabold">{brl(preco)}</p>
        <p className="mt-1 text-sm text-white/80">
          Sobram <strong className="text-brand-light">{brl(sobra)}</strong> para você {emCada}.
        </p>
      </div>
    </div>
  );
}

function Linha({
  visivel,
  rotulo,
  valor,
  forte = false,
  cor = "text-ink",
}: {
  visivel: boolean;
  rotulo: string;
  valor: string;
  forte?: boolean;
  cor?: string;
}) {
  if (!visivel) return <div className="h-5" aria-hidden />;
  return (
    <div className="venda-linha flex justify-between gap-3">
      <span className={forte ? "font-semibold text-ink" : "text-muted"}>{rotulo}</span>
      <span className={`tabular-nums ${forte ? "font-extrabold" : "font-semibold"} ${cor}`}>{valor}</span>
    </div>
  );
}
