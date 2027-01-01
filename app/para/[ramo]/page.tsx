import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PaginaDeVenda } from "@/components/venda/PaginaDeVenda";
import { RAMOS, ramoDoSlug, textosVenda } from "@/lib/venda";

/** A mesma página de venda, falando com um ramo só: /para/hamburguer, /para/pizza... */

export const revalidate = 60;
export const dynamicParams = false;

type Props = { params: Promise<{ ramo: string }> };

export function generateStaticParams() {
  return RAMOS.map(({ slug }) => ({ ramo: slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { tituloAba, descricao } = textosVenda(ramoDoSlug((await params).ramo));
  return { title: tituloAba, description: descricao };
}

export default async function PaginaDoRamo({ params }: Props) {
  const ramo = ramoDoSlug((await params).ramo);
  if (!ramo) notFound();
  return <PaginaDeVenda ramo={ramo} />;
}
