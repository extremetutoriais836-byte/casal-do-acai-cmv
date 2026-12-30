import type { LucideIcon } from "lucide-react";
import { CupSoda, Hamburger, Pizza, Receipt, ShoppingBasket, Soup, TrendingUp, UtensilsCrossed } from "lucide-react";
import type { Nicho } from "@/lib/categorias";

/**
 * As QUATRO etapas do app, NESTA ORDEM. É uma sequência, não um menu.
 * Rótulos na linguagem do dono da loja (briefing §7), com as marcas de `falar`.
 * `etapa` liga o item ao contador de progresso.
 */
export interface NavItem {
  href: string;
  label: string;
  descricao: string;
  icon: LucideIcon;
  etapa: 1 | 2 | 3 | 4;
  /** O que precisa estar feito para a etapa contar como concluída. */
  requer: "insumos" | "fichas" | "copos_mes" | null;
}

/** O desenho da etapa 2 acompanha o que a loja vende. */
export const ICONE_NICHO: Record<Nicho, LucideIcon> = {
  acaiteria: CupSoda,
  hamburgueria: Hamburger,
  marmitaria: Soup,
  pizzaria: Pizza,
  outro: UtensilsCrossed,
};

export const NAV_ITENS: NavItem[] = [
  {
    href: "/insumos",
    label: "O que você compra",
    descricao: "Ingredientes e embalagens",
    icon: ShoppingBasket,
    etapa: 1,
    requer: "insumos",
  },
  {
    href: "/fichas",
    label: "O que vai em cada {copo}",
    descricao: "Monte como você serve",
    icon: CupSoda,
    etapa: 2,
    requer: "fichas",
  },
  {
    href: "/custos-fixos",
    label: "Minha loja",
    descricao: "Onde vende, gastos e volume",
    icon: Receipt,
    etapa: 3,
    requer: "copos_mes",
  },
  {
    href: "/dashboard",
    label: "Seus preços",
    descricao: "O número de cada lugar",
    icon: TrendingUp,
    etapa: 4,
    requer: null,
  },
];
