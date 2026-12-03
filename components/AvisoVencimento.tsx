"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarClock } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { brl, dataBR } from "@/lib/format";
import { diasRestantes } from "@/lib/acesso";

/** A partir de quantos dias antes do vencimento o aviso aparece. */
const AVISAR_COM = 5;

/**
 * Faixa discreta no topo do app quando a assinatura está perto de vencer.
 * Renovar antes não perde dias: o mês novo soma ao que falta.
 */
export function AvisoVencimento() {
  const { restaurante, config } = useApp();
  const pathname = usePathname();
  if (!config.cobrancaAtiva || !restaurante || restaurante.acesso !== "pendente") return null;
  if (pathname === "/assinatura") return null;

  const dias = diasRestantes(restaurante.acesso_ate);
  if (dias === null || dias > AVISAR_COM || dias < 0) return null;

  const quando = dias <= 0 ? "hoje" : dias === 1 ? "amanhã" : `em ${dias} dias`;

  return (
    <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-warn/30 bg-warn-soft px-4 py-3">
      <CalendarClock size={18} className="shrink-0 text-warn" />
      <p className="min-w-0 flex-1 text-sm text-ink">
        Sua assinatura vence <strong>{quando}</strong> ({dataBR(restaurante.acesso_ate)}).
        Renovar agora não perde nenhum dia.
      </p>
      <Link
        href="/assinatura"
        className="shrink-0 rounded-lg bg-brand px-3 py-2 text-xs font-semibold text-white hover:bg-brand-vivid"
      >
        Renovar{config.precoRenovacao !== null ? ` por ${brl(config.precoRenovacao)}` : ""}
      </Link>
    </div>
  );
}
