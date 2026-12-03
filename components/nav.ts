import type { LucideIcon } from "lucide-react";
import { ShoppingBasket, CupSoda, Receipt, TrendingUp } from "lucide-react";

/**
 * As QUATRO etapas do app, NESTA ORDEM. É uma sequência, não um menu.
 * Rótulos na linguagem do dono de açaiteria (briefing §7).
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
    label: "O que vai em cada copo",
    descricao: "Monte como você serve",
    icon: CupSoda,
    etapa: 2,
    requer: "fichas",
  },
  {
    href: "/custos-fixos",
    label: "Minha loja",
    descricao: "Entrega, gastos e volume",
    icon: Receipt,
    etapa: 3,
    requer: "copos_mes",
  },
  {
    href: "/dashboard",
    label: "Seu preço no iFood",
    descricao: "O número pra digitar",
    icon: TrendingUp,
    etapa: 4,
    requer: null,
  },
];
