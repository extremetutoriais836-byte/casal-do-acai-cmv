"use client";

import { MessageCircle } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { linkDaLocus } from "@/lib/ajuda";

/** "Falar com a Locus no WhatsApp". Sem número no /admin, não aparece. */
export function FalarComLocus({ onde }: { onde: "menu" | "pagina" }) {
  const { config, restaurante } = useApp();
  const link = linkDaLocus(config.whatsappAjuda, "ajuda", restaurante?.nome_loja);
  if (!link) return null;
  return (
    <a
      href={link}
      target="_blank"
      rel="noopener noreferrer"
      className={
        onde === "menu"
          ? "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-brand hover:bg-brand/10"
          : "mx-auto mt-8 flex w-fit items-center gap-2 rounded-full bg-card px-4 py-2.5 text-sm font-semibold text-brand ring-1 ring-line hover:bg-line/40"
      }
    >
      <MessageCircle size={16} className="shrink-0" />
      {onde === "menu" ? "Ajuda no WhatsApp" : "Travou? Fale com a Locus no WhatsApp"}
    </a>
  );
}

/** Convite discreto para a gestão da Locus, com o texto do /admin. */
export function ConviteGestao() {
  const { config, restaurante } = useApp();
  const link = linkDaLocus(config.whatsappAjuda, "gestao", restaurante?.nome_loja);
  if (!link || !config.conviteGestao) return null;
  return (
    <a href={link} target="_blank" rel="noopener noreferrer" className="block rounded-2xl border border-line bg-card p-5 hover:bg-line/20">
      <span className="block text-sm font-bold text-ink">{config.conviteGestao.titulo}</span>
      <span className="mt-1 block text-sm text-muted">
        {config.conviteGestao.texto} <span className="font-semibold text-brand underline">Falar com a Locus</span>
      </span>
    </a>
  );
}
