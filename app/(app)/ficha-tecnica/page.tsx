import { redirect } from "next/navigation";

/** "A conta completa" virou parte de "Seu cardápio". O endereço antigo leva até lá. */
export default async function FichaTecnicaPage({ searchParams }: { searchParams: Promise<{ copo?: string | string[] }> }) {
  const { copo } = await searchParams;
  redirect(typeof copo === "string" ? `/dashboard?copo=${encodeURIComponent(copo)}#cardapio` : "/dashboard#cardapio");
}
