import type { Metadata } from "next";
import { PaginaDeVenda, type Oferta } from "@/components/venda/PaginaDeVenda";
import { diasTesteDe } from "@/lib/acesso";

/**
 * "/" — a página de venda. Quem já está logado nunca chega aqui: o proxy
 * manda direto ao app.
 *
 * Preço e dias grátis vêm de config_app (leitura pública). Salvar no painel
 * refaz a página na hora; fora isso, ela se renova a cada minuto. Se o banco
 * não responder, a página continua de pé — só sem o preço.
 */

export const revalidate = 60;

export const metadata: Metadata = {
  title: "Calculadora de CMV para açaiteria · Locus",
  description:
    "Descubra quanto custa cada copo de açaí e por quanto vender no iFood. Com bônus: guia de boas práticas do iFood e e-books do Casal do Açaí.",
};

async function lerOferta(): Promise<Oferta> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const vazia: Oferta = { ativa: false, renovacao: null, dias: 7 };
  if (!url || !anon) return vazia;
  try {
    const r = await fetch(
      `${url}/rest/v1/config_app?select=chave,valor&chave=in.(cobranca_ativa,preco_renovacao,dias_teste)`,
      { headers: { apikey: anon, Authorization: `Bearer ${anon}` }, next: { revalidate: 60 } }
    );
    if (!r.ok) return vazia;
    const linhas = (await r.json()) as { chave: string; valor: unknown }[];
    const m = new Map(linhas.map((l) => [l.chave, l.valor]));
    const num = (v: unknown) => {
      const n = Number(v);
      return Number.isFinite(n) && n > 0 ? n : null;
    };
    return {
      ativa: m.get("cobranca_ativa") === true,
      renovacao: num(m.get("preco_renovacao")),
      dias: diasTesteDe(m.get("dias_teste")),
    };
  } catch {
    return vazia;
  }
}

export default async function Pagina() {
  return <PaginaDeVenda oferta={await lerOferta()} />;
}
