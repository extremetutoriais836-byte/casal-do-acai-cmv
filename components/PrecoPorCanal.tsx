import Link from "next/link";
import { tituloCanal, type PrecoNoCanal } from "@/lib/canais";
import { brl } from "@/lib/format";

/** O mesmo copo em cada lugar onde a loja vende, lado a lado. */
export function PrecoPorCanal({
  precos,
  escuro = false,
  className = "",
}: {
  precos: PrecoNoCanal[];
  /** Dentro do cartão escuro; é também onde "digite sua taxa" vira link. */
  escuro?: boolean;
  className?: string;
}) {
  const colunas = precos.length === 3 ? "grid-cols-3" : precos.length === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-2";
  const apagado = escuro ? "text-white/70" : "text-muted";
  return (
    <ul className={`grid gap-2 ${colunas} ${className}`}>
      {precos.map(({ canal, r }) => (
        <li key={canal.id} className={`min-w-0 rounded-lg px-2.5 py-2 ${escuro ? "bg-white/10" : "bg-surface ring-1 ring-line"}`}>
          <span className={`block text-[11px] font-semibold ${apagado}`}>{tituloCanal(canal.id)}</span>
          {r === null ? (
            <span className={`block text-xs font-semibold ${escuro ? "text-accent" : "text-warn"}`}>
              {escuro ? (
                <Link href="/custos-fixos" className="underline">
                  digite sua taxa
                </Link>
              ) : (
                "digite sua taxa"
              )}
            </span>
          ) : (
            <>
              <span className={`block text-sm font-bold tabular-nums ${escuro ? "text-white" : "text-brand-deep"}`}>
                {brl(r.precoSugerido)}
              </span>
              <span className={`block text-[11px] tabular-nums ${escuro ? "text-white/85" : "text-profit"}`}>
                sobra {brl(r.sobra)}
              </span>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}
