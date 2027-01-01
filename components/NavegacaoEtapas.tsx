"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { useVocab } from "./AppContext";
import { NAV_ITENS } from "./nav";

/**
 * Voltar uma etapa — só no MOBILE.
 *
 * No desktop a sidebar fica sempre visível e cumpre esse papel; no celular
 * ela vive atrás do menu. Avançar NÃO fica aqui: cada etapa tem o seu
 * próprio botão primário no fim do conteúdo ("Próximo: minha loja", "Ver
 * meu resultado"), e dois botões de avançar na mesma tela só fariam o dono
 * se perguntar qual dos dois é o certo.
 */
export function NavegacaoEtapas() {
  const pathname = usePathname();
  const { t } = useVocab();
  const idx = NAV_ITENS.findIndex((i) => i.href === pathname);
  if (idx === -1) return null;

  const anterior = idx > 0 ? NAV_ITENS[idx - 1] : null;
  if (!anterior) return null;

  return (
    <nav
      aria-label="Voltar uma etapa"
      className="mt-8 border-t border-line pt-4 md:hidden"
    >
      <Link
        href={anterior.href}
        className="flex items-center gap-2 rounded-xl border border-line bg-card px-3 py-3 text-left active:bg-line/50"
      >
        <ChevronLeft size={18} className="shrink-0 text-muted" />
        <span className="min-w-0">
          <span className="block text-[11px] text-muted">Voltar</span>
          <span className="block truncate text-sm font-semibold text-ink">
            {t(anterior.label)}
          </span>
        </span>
      </Link>

      <p className="mt-3 text-center text-xs text-muted">
        Etapa {idx + 1} de {NAV_ITENS.length}
      </p>
    </nav>
  );
}
