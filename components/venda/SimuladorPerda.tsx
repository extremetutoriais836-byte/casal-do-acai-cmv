"use client";

import { useState } from "react";
import { brl } from "@/lib/format";
import { COPO_EXEMPLO, PERDA_POR_COPO, PRECO_NO_CHUTE } from "@/lib/exemploVenda";

/**
 * "Quanto fica na mesa": quem vende o copo no chute (R$ 18,00) quando o
 * preço certo seria R$ 20,90 deixa R$ 2,03 por copo, já descontada a taxa.
 * O lojista mexe no volume e vê o tamanho disso no mês — e com quantos
 * copos a assinatura se paga.
 */
export function SimuladorPerda({ renovacao }: { renovacao: number | null }) {
  const [copos, setCopos] = useState(400);
  const mes = PERDA_POR_COPO * copos;
  const sePagaCom = renovacao ? Math.ceil(renovacao / PERDA_POR_COPO) : null;

  return (
    <div className="rounded-2xl border border-line bg-card p-5 shadow-sm">
      <p className="text-sm text-muted">
        Exemplo: o copo de 300 ml vendido a <strong className="text-ink">{brl(PRECO_NO_CHUTE)}</strong>, quando o
        preço certo seria <strong className="text-ink">{brl(COPO_EXEMPLO.precoSugerido)}</strong>, deixa{" "}
        <strong className="text-loss">{brl(PERDA_POR_COPO)}</strong> a menos no seu bolso em cada copo — já
        descontada a taxa do iFood.
      </p>

      <label className="mt-5 block">
        <span className="flex items-center justify-between text-sm font-semibold text-ink">
          Quantos copos você vende por mês?
          <span className="rounded-lg bg-surface px-2.5 py-1 tabular-nums ring-1 ring-line">{copos}</span>
        </span>
        <input
          type="range"
          min={100}
          max={2000}
          step={50}
          value={copos}
          onChange={(e) => setCopos(Number(e.target.value))}
          className="mt-3 w-full cursor-pointer accent-brand"
          aria-label="Copos vendidos por mês"
        />
      </label>

      <div className="mt-5 grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-loss-soft p-3 text-center">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-loss">Por mês</p>
          <p className="mt-1 text-xl font-extrabold tabular-nums text-loss">{brl(mes)}</p>
        </div>
        <div className="rounded-xl bg-loss-soft p-3 text-center">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-loss">Por ano</p>
          <p className="mt-1 text-xl font-extrabold tabular-nums text-loss">{brl(mes * 12)}</p>
        </div>
      </div>

      {sePagaCom !== null && renovacao !== null && (
        <p className="mt-4 rounded-xl bg-profit-soft p-3 text-center text-sm text-ink">
          A assinatura de <strong>{brl(renovacao)}/mês</strong> se paga com{" "}
          <strong className="text-profit">
            {sePagaCom} {sePagaCom === 1 ? "copo" : "copos"}
          </strong>{" "}
          vendidos no preço certo.
        </p>
      )}
    </div>
  );
}
