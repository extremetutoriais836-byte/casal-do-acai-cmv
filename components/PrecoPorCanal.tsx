import Link from "next/link";
import { noCanal, tituloCanal, type PrecoNoCanal } from "@/lib/canais";
import { brl } from "@/lib/format";

/**
 * Regra 2: o preço conta o que o cliente costuma pegar, então o outro lado
 * aparece SEMPRE ao lado dele. Nunca dizer que a margem está garantida.
 */
export function PiorCaso({
  precos,
  escuro = false,
  className = "",
}: {
  precos: PrecoNoCanal[];
  escuro?: boolean;
  className?: string;
}) {
  const casos = precos.flatMap(({ canal, r }) => (r?.piorCaso ? [{ id: canal.id, sobra: r.piorCaso.sobra }] : []));
  if (casos.length === 0) return null;
  const perdeEm = (c: { sobra: number }) => c.sobra < -0.005;
  const perde = casos.some(perdeEm);
  const cor = perde
    ? escuro
      ? "bg-loss text-white"
      : "bg-loss-soft text-loss"
    : escuro
      ? "bg-white/10 text-white/85"
      : "bg-surface text-ink ring-1 ring-line";
  return (
    <p className={`rounded-lg px-3 py-2 text-xs leading-relaxed ${cor} ${className}`}>
      Se o cliente pegar os mais caros,{" "}
      {casos.map((c, k) => (
        <span key={c.id}>
          {k > 0 && (k === casos.length - 1 ? " e " : ", ")}
          {(k === 0 || perdeEm(c) !== perdeEm(casos[k - 1])) && (perdeEm(c) ? "você perde " : "sobram ")}
          <strong className="tabular-nums">{brl(Math.abs(c.sobra))}</strong>
          {casos.length > 1 && ` ${noCanal(c.id)}`}
        </span>
      ))}
      .
    </p>
  );
}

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
                {brl(r.precoTabela)}
              </span>
              {r.descontoPct > 0 && (
                <span className={`block text-[11px] tabular-nums ${apagado}`}>
                  paga {brl(r.precoSugerido)}
                </span>
              )}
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
