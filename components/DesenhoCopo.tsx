"use client";

import { ICONE_NICHO } from "@/components/nav";
import { useVocab } from "@/components/AppContext";

/** O desenho do item no cardápio, conforme o que a loja vende. */
export function DesenhoItem({ ml, apagado = false }: { ml: number | null; apagado?: boolean }) {
  const { v } = useVocab();
  if (v.nicho === "acaiteria") return <DesenhoCopo ml={ml} apagado={apagado} />;
  const Icone = ICONE_NICHO[v.nicho];
  return (
    <span className="flex h-20 w-14 shrink-0 items-center justify-center" aria-hidden="true">
      <span className={`flex h-14 w-14 items-center justify-center rounded-2xl ${apagado ? "bg-line/60 text-muted" : "bg-brand/10 text-brand"}`}>
        <Icone size={30} strokeWidth={1.6} />
      </span>
    </span>
  );
}

/** Copo desenhado na proporção do tamanho: 1 litro é o maior, 300 ml bem menor. */
function DesenhoCopo({ ml, apagado = false }: { ml: number | null; apagado?: boolean }) {
  const escala = Math.min(1, Math.max(0.42, Math.sqrt((ml ?? 500) / 1000)));
  return (
    <span className="flex h-20 w-14 shrink-0 items-end justify-center" aria-hidden="true">
      <svg viewBox="0 0 56 80" style={{ height: 80 * escala, width: 56 * escala }} className={apagado ? "opacity-35 grayscale" : ""}>
        {/* cobertura */}
        <path d="M10 24c0-9 8-15 18-15s18 6 18 15z" className="fill-brand-light" />
        <circle cx="22" cy="15" r="2.2" className="fill-warn" />
        <circle cx="33" cy="14" r="2.2" className="fill-loss" />
        <circle cx="28" cy="19" r="2" className="fill-warn" />
        {/* copo com açaí */}
        <path d="M8 26h40l-5 48a5 5 0 0 1-5 4H18a5 5 0 0 1-5-4z" className="fill-brand-deep" />
        <path d="M12 44h32l-1.6 15H13.6z" className="fill-brand" />
        <rect x="5" y="22" width="46" height="5" rx="2.5" className="fill-line stroke-muted" strokeWidth="0.8" />
        {/* colher */}
        <path d="M39 22 46 3" className="stroke-muted" strokeWidth="2.6" strokeLinecap="round" fill="none" />
      </svg>
    </span>
  );
}
