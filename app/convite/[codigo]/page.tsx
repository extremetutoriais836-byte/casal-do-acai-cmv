import type { Metadata } from "next";
import { PaginaDeVenda } from "@/components/venda/PaginaDeVenda";
import { lerConfigCobranca } from "@/lib/acesso";
import { diasDoLink, normalizarCodigo } from "@/lib/convite";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

/**
 * /convite/<codigo> — a página de venda com os dias grátis do link. Sempre
 * lida na hora: link desativado, vencido ou esgotado já aparece como tal,
 * com os dias padrão no lugar.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Você ganhou um teste grátis · Calculadora de CMV Locus",
  description: "Descubra quanto custa cada copo de açaí e por quanto vender no app de delivery.",
  robots: { index: false, follow: false },
};

export default async function PaginaDoConvite({ params }: { params: Promise<{ codigo: string }> }) {
  const codigo = normalizarCodigo((await params).codigo);
  const admin = getSupabaseAdmin();
  const [cobranca, dias] = await Promise.all([lerConfigCobranca(admin), diasDoLink(admin, codigo)]);
  return (
    <PaginaDeVenda
      oferta={{ ativa: cobranca.ativa, renovacao: cobranca.precoRenovacao, dias: dias ?? cobranca.diasTeste }}
      convite={{ codigo: codigo ?? "", valido: dias !== null }}
    />
  );
}
