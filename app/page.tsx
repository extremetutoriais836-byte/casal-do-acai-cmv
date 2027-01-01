import type { Metadata } from "next";
import { PaginaDeVenda } from "@/components/venda/PaginaDeVenda";
import { textosVenda } from "@/lib/venda";

/**
 * Página de venda — o que quem chega pelo link vê primeiro. Quem já está
 * logado nunca chega aqui: o proxy manda direto ao app.
 */

export const revalidate = 60;

const { tituloAba, descricao } = textosVenda(null);
export const metadata: Metadata = { title: tituloAba, description: descricao };

export default function Inicio() {
  return <PaginaDeVenda ramo={null} />;
}
