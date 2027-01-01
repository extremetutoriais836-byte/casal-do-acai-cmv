"use client";

import { useState } from "react";
import { brl } from "@/lib/format";

/**
 * "Quanto fica na mesa": quem vende no chute deixa um pouco em cada venda, já
 * descontada a taxa. O lojista mexe no volume e vê o tamanho disso no mês — e
 * com quantas vendas a assinatura se paga.
 */
export function SimuladorPerda({
  renovacao,
  exemplo,
  precoCerto,
  precoNoChute,
  perda,
  copo,
  copos,
  feminino,
}: {
  renovacao: number | null;
  /** "copo de açaí de 300 ml" */
  exemplo: string;
  precoCerto: number;
  precoNoChute: number;
  /** A menos no bolso, por venda. */
  perda: number;
  copo: string;
  copos: string;
  feminino: boolean;
}) {
  const [volume, setVolume] = useState(400);
  const mes = perda * volume;
  const sePagaCom = renovacao ? Math.ceil(renovacao / perda) : null;

  return (
    <div className="rounded-2xl border border-line bg-card p-5 shadow-sm">
      <p className="text-sm text-muted">
        Exemplo: {feminino ? "a" : "o"} {exemplo} {feminino ? "vendida" : "vendido"} a <strong className="text-ink">{brl(precoNoChute)}</strong>, quando o
        preço certo seria <strong className="text-ink">{brl(precoCerto)}</strong>, deixa{" "}
        <strong className="text-loss">{brl(perda)}</strong> a menos no seu bolso em cada {copo} — já
        descontada a taxa do iFood.
      </p>

      <label className="mt-5 block">
        <span className="flex items-center justify-between text-sm font-semibold text-ink">
          {feminino ? "Quantas" : "Quantos"} {copos} você vende por mês?
          <span className="rounded-lg bg-surface px-2.5 py-1 tabular-nums ring-1 ring-line">{volume}</span>
        </span>
        <input
          type="range"
          min={100}
          max={2000}
          step={50}
          value={volume}
          onChange={(e) => setVolume(Number(e.target.value))}
          className="mt-3 w-full cursor-pointer accent-brand"
          aria-label={`Vendas por mês: ${copos}`}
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
            {sePagaCom} {sePagaCom === 1 ? copo : copos}
          </strong>{" "}
          no preço certo.
        </p>
      )}
    </div>
  );
}
