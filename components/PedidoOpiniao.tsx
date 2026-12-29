"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MessageSquareHeart } from "lucide-react";
import { useApp } from "@/components/AppContext";

/** Aviso no topo para quem ganhou dias extras: some quando ele responde. */
export function PedidoOpiniao() {
  const { restaurante } = useApp();
  const pathname = usePathname();
  if (!restaurante?.feedback_pendente || pathname === "/opiniao") return null;
  return (
    <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-brand/20 bg-brand/5 px-4 py-3">
      <MessageSquareHeart size={18} className="shrink-0 text-brand" />
      <p className="min-w-0 flex-1 text-sm text-ink">
        Você ganhou mais dias grátis. Conta pra gente o que achou da calculadora? São 3 perguntas.
      </p>
      <Link
        href="/opiniao"
        className="shrink-0 rounded-lg bg-brand px-3 py-2 text-xs font-semibold text-white hover:bg-brand-vivid"
      >
        Responder
      </Link>
    </div>
  );
}
