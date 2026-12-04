import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BookOpen, Calculator, Check, CupSoda, Receipt, ShoppingBasket, TrendingUp } from "lucide-react";
import { Logo } from "@/components/Logo";
import { PassosAssinatura } from "@/components/PassosAssinatura";
import { MATERIAIS } from "@/lib/materiais";
import { brl } from "@/lib/format";

/**
 * Página de venda — o que quem chega pelo link vê primeiro.
 *
 * Quem já está logado nunca chega aqui: o proxy manda direto ao app. O
 * pagamento precisa de uma conta (é ela que o Asaas libera), então o botão
 * leva ao cadastro, e o cadastro leva direto à tela de pagamento.
 *
 * Os preços vêm de config_app (leitura pública), atualizados a cada minuto,
 * para o admin poder mudar sem novo deploy. Se o banco não responder, a
 * página continua de pé — só sem o preço.
 */

export const revalidate = 60;

export const metadata: Metadata = {
  title: "Calculadora de CMV para açaiteria · Locus",
  description:
    "Descubra quanto custa cada copo de açaí e por quanto vender no iFood. Com bônus: guia de boas práticas do iFood e e-books do Casal do Açaí.",
};

interface Oferta {
  ativa: boolean;
  primeiroMes: number | null;
  renovacao: number | null;
}

async function lerOferta(): Promise<Oferta> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const vazia = { ativa: false, primeiroMes: null, renovacao: null };
  if (!url || !anon) return vazia;
  try {
    const r = await fetch(
      `${url}/rest/v1/config_app?select=chave,valor&chave=in.(cobranca_ativa,preco_primeiro_mes,preco_renovacao)`,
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
      primeiroMes: num(m.get("preco_primeiro_mes")),
      renovacao: num(m.get("preco_renovacao")),
    };
  } catch {
    return vazia;
  }
}

const PASSOS = [
  { icone: ShoppingBasket, titulo: "O que você compra", texto: "O preço do pacote. A conta por grama é nossa." },
  { icone: CupSoda, titulo: "O que vai em cada copo", texto: "O que sempre vai e os adicionais grátis que o cliente escolhe." },
  { icone: Receipt, titulo: "Sua loja", texto: "Taxa do iFood, gastos do mês e quantos copos você vende." },
  { icone: TrendingUp, titulo: "Seu preço no iFood", texto: "O número pronto para digitar no cardápio." },
];

export default async function PaginaDeVenda() {
  const oferta = await lerOferta();
  const comPreco = oferta.ativa && oferta.primeiroMes !== null;
  const cta = comPreco ? "Assinar agora" : "Começar agora";

  return (
    <div className="min-h-screen bg-surface">
      {/* ---------------- Topo ---------------- */}
      <section className="brand-glow px-4 pb-14 pt-8 text-white">
        <div className="mx-auto max-w-3xl">
          <div className="flex items-center justify-between gap-4">
            <Logo variant="dark" size={34} />
            <Link href="/login" className="text-sm font-semibold text-brand-light hover:text-white">
              Entrar
            </Link>
          </div>

          <h1 className="mt-12 text-3xl font-extrabold leading-tight sm:text-5xl">
            Descubra por quanto vender cada copo de açaí no iFood.
          </h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-white/80">
            Você cadastra o que compra e monta seus copos. A calculadora desconta a taxa do app e
            os seus gastos fixos e entrega o preço pronto para digitar no cardápio.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link
              href="/cadastro"
              className="flex items-center gap-2 rounded-xl bg-brand-light px-6 py-3.5 text-base font-bold text-accent-ink hover:opacity-90"
            >
              {cta} <ArrowRight size={18} />
            </Link>
            {comPreco && (
              <span className="text-sm text-white/80">
                {brl(oferta.primeiroMes)} o primeiro mês
                {oferta.renovacao !== null && <> · depois {brl(oferta.renovacao)}/mês</>}
              </span>
            )}
          </div>

          {comPreco && (
            <div className="mt-8 max-w-md rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10">
              <p className="mb-3 text-center text-[11px] font-semibold uppercase tracking-wide text-white/60">
                Como assinar
              </p>
              <PassosAssinatura atual={0} escuro />
            </div>
          )}

          {/* Amostra do resultado */}
          <div className="mt-10 max-w-md rounded-2xl bg-white/[0.06] p-5 ring-1 ring-white/15">
            <p className="text-[11px] uppercase tracking-wide text-white/60">Exemplo · copo de 300 ml</p>
            <p className="mt-1 text-2xl font-extrabold">Coloque a R$ 20,90 no iFood.</p>
            <p className="mt-2 text-sm text-white/75">
              Depois da taxa do app, do custo do copo e da parte dos gastos fixos, sobram{" "}
              <strong className="text-brand-light">R$ 5,34</strong> em cada venda.
            </p>
          </div>
        </div>
      </section>

      {/* ---------------- Como funciona ---------------- */}
      <section className="px-4 py-12">
        <div className="mx-auto max-w-3xl">
          <h2 className="text-xs font-bold uppercase tracking-wide text-brand">Como funciona</h2>
          <p className="mt-1 text-2xl font-extrabold text-ink">Quatro passos, uns 10 minutos.</p>
          <ol className="mt-6 grid gap-3 sm:grid-cols-2">
            {PASSOS.map((p, i) => (
              <li key={p.titulo} className="flex gap-3 rounded-2xl border border-line bg-card p-4">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
                  <p.icone size={18} />
                </span>
                <span>
                  <span className="block text-sm font-bold text-ink">
                    {i + 1}. {p.titulo}
                  </span>
                  <span className="mt-0.5 block text-sm text-muted">{p.texto}</span>
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-4 flex items-start gap-2 text-sm text-muted">
            <Calculator size={16} className="mt-0.5 shrink-0 text-brand" />
            Não sabe por onde começar? Um botão monta o cardápio padrão de açaiteria — 14
            ingredientes e 4 copos — e você só troca os preços.
          </p>
        </div>
      </section>

      {/* ---------------- Bônus ---------------- */}
      <section className="bg-card px-4 py-12">
        <div className="mx-auto max-w-3xl">
          <h2 className="text-xs font-bold uppercase tracking-wide text-brand">Bônus para baixar</h2>
          <p className="mt-1 text-2xl font-extrabold text-ink">Vem junto com a assinatura.</p>
          <ul className="mt-6 space-y-3">
            {MATERIAIS.map((m) => (
              <li key={m.slug} className="flex gap-3 rounded-2xl border border-line bg-surface p-4">
                <BookOpen size={18} className="mt-0.5 shrink-0 text-brand" />
                <span>
                  <span className="block text-sm font-bold text-ink">
                    {m.titulo}
                    {m.origem === "casal" && (
                      <span className="ml-2 text-[11px] font-semibold text-muted">e-book Casal do Açaí</span>
                    )}
                  </span>
                  <span className="mt-0.5 block text-sm text-muted">{m.descricao}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ---------------- Preço ---------------- */}
      <section className="px-4 py-12">
        <div className="mx-auto max-w-md rounded-2xl bg-brand-deep p-6 text-white">
          {comPreco ? (
            <>
              <p className="text-sm text-white/70">Assinatura</p>
              <p className="mt-1">
                <span className="text-4xl font-extrabold text-brand-light">{brl(oferta.primeiroMes)}</span>
                <span className="ml-2 text-sm text-white/70">o primeiro mês</span>
              </p>
              {oferta.renovacao !== null && (
                <p className="mt-1 text-sm text-white/80">
                  Depois, {brl(oferta.renovacao)} por mês — renova só se quiser.
                </p>
              )}
            </>
          ) : (
            <p className="text-xl font-extrabold">Comece agora.</p>
          )}
          <ul className="mt-5 space-y-2 text-sm text-white/85">
            {[
              "Calculadora completa, no celular e no computador",
              "Guia do iFood + 4 e-books do Casal do Açaí",
              comPreco ? "Pix, boleto ou cartão · sem fidelidade" : "Seus dados ficam salvos",
            ].map((t) => (
              <li key={t} className="flex items-center gap-2">
                <Check size={15} className="shrink-0 text-brand-light" /> {t}
              </li>
            ))}
          </ul>
          {comPreco && (
            <div className="mt-6 border-t border-white/10 pt-5">
              <PassosAssinatura atual={0} escuro />
            </div>
          )}
          <Link
            href="/cadastro"
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-brand-light px-5 py-3.5 text-base font-bold text-accent-ink hover:opacity-90"
          >
            {cta} <ArrowRight size={18} />
          </Link>
          <p className="mt-3 text-center text-xs text-white/60">
            Já é assinante?{" "}
            <Link href="/login" className="font-semibold text-brand-light hover:text-white">
              Entrar
            </Link>
          </p>
        </div>
      </section>

      <footer className="pb-10 text-center text-xs text-muted">
        Ferramenta desenvolvida pela{" "}
        <a
          href="https://locuscompany.com.br"
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-brand hover:text-brand-vivid"
        >
          Locus Company
        </a>
      </footer>
    </div>
  );
}
