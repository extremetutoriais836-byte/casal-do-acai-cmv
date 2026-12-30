import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  BadgePercent,
  BookOpen,
  Building2,
  Calculator,
  Check,
  CupSoda,
  IceCreamCone,
  Receipt,
  ShoppingBasket,
  TrendingUp,
  X,
} from "lucide-react";
import { Logo } from "@/components/Logo";
import { PassosAssinatura } from "@/components/PassosAssinatura";
import { Revelar } from "@/components/venda/Revelar";
import { ContadorPreco } from "@/components/venda/ContadorPreco";
import { DemoCalculadora } from "@/components/venda/DemoCalculadora";
import { SimuladorPerda } from "@/components/venda/SimuladorPerda";
import { BotaoFixo } from "@/components/venda/BotaoFixo";
import { MATERIAIS } from "@/lib/materiais";
import { brl } from "@/lib/format";
import { COPO_EXEMPLO, TAXA_NO_PRECO } from "@/lib/exemploVenda";
import { diasTesteDe } from "@/lib/acesso";
import { diasGratis, regraRenovacao, resumoOferta } from "@/lib/oferta";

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
  /** Mensalidade no cartão, com renovação automática. */
  renovacao: number | null;
  /** Dias grátis antes da 1ª mensalidade. */
  dias: number;
}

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

const PASSOS = [
  { icone: ShoppingBasket, titulo: "O que você compra", texto: "O preço do pacote. A conta por grama é nossa." },
  { icone: CupSoda, titulo: "O que vai em cada copo", texto: "O que sempre vai e os adicionais grátis que o cliente escolhe." },
  { icone: Receipt, titulo: "Sua loja", texto: "Taxa do iFood, gastos do mês e quantos copos você vende." },
  { icone: TrendingUp, titulo: "Seu preço no iFood", texto: "O número pronto para digitar no cardápio." },
];

const VAZAMENTOS = [
  {
    icone: IceCreamCone,
    titulo: "Adicional grátis sem conta",
    valor: COPO_EXEMPLO.custoAdicionais,
    texto: "O cliente escolhe os 3 mais caros. Se o preço não prevê isso, sai do seu bolso.",
  },
  {
    icone: BadgePercent,
    titulo: "Taxa do iFood esquecida",
    valor: TAXA_NO_PRECO,
    texto: "É o que o app fica de cada venda. Quem não põe no preço descobre no repasse.",
  },
  {
    icone: Building2,
    titulo: "Aluguel fora do preço",
    valor: COPO_EXEMPLO.fixoPorCopo,
    texto: "Luz, aluguel e ajudante também são custo do copo — divididos pelo que você vende.",
  },
];

const ANTES = [
  "Preço copiado do concorrente ou no chute",
  "Adicional grátis que ninguém contou",
  "Taxa do iFood descoberta no repasse",
  "Promoção que dá prejuízo sem você saber",
];
const DEPOIS = [
  "Preço calculado copo a copo, terminado em ,90",
  "Os adicionais mais caros já dentro da conta",
  "Taxa e gastos fixos descontados antes",
  "Simulador mostra até onde dá para dar desconto",
];

const PERGUNTAS = [
  {
    p: "Preciso entender de CMV ou de planilha?",
    r: "Não. Você informa o que compra e como monta o copo; a conta é da calculadora. O resultado é uma frase: o preço para digitar no iFood.",
  },
  {
    p: "E se eu não souber o preço de tudo?",
    r: "Comece pelo cardápio padrão de açaiteria — 14 ingredientes e 4 copos já montados — e troque os preços aos poucos. O que ainda for de exemplo fica marcado.",
  },
  {
    p: "Serve para 99Food, Keeta e entrega própria?",
    r: "Sim. Você escolhe o app (iFood, 99Food ou Keeta) e o plano — entrega pelo app ou motoboy próprio — e a taxa vem preenchida. Se o seu contrato for diferente, é só digitar a sua.",
  },
  {
    p: "Como funcionam os 7 dias grátis?",
    r: "Você cria a conta e cadastra o cartão de crédito — hoje não é cobrado nada — e usa a calculadora completa por 7 dias. No fim do teste, a 1ª mensalidade é cobrada no cartão, e o app avisa antes.",
  },
  {
    p: "A assinatura renova sozinha?",
    r: "Sim. Depois dos 7 dias grátis, a mensalidade é cobrada automaticamente todo mês no cartão cadastrado, até você cancelar. Em Minha assinatura você vê a data da próxima cobrança.",
  },
  {
    p: "Posso cancelar quando quiser?",
    r: "Sim, a qualquer momento, em Minha assinatura, com um clique — sem multa e sem fidelidade. Cancelando durante o teste, nada é cobrado. Depois, você usa até o fim do mês já pago e nada mais é cobrado.",
  },
  {
    p: "Se eu cancelar, perco o que cadastrei?",
    r: "Não. Seus copos, preços e gastos ficam salvos. Se assinar de novo, está tudo lá.",
  },
  {
    p: "Funciona no celular?",
    r: "Sim — foi feito primeiro para o celular. Também funciona no computador.",
  },
  {
    p: "Como recebo os bônus?",
    r: "Na aba Seus bônus, dentro do app, liberados no 1º pagamento. Cada material é um PDF para baixar e consultar quando quiser.",
  },
];

/** "Menos que N copos": âncora do preço no próprio produto do lojista. */
function emCopos(preco: number): number {
  return Math.ceil(preco / COPO_EXEMPLO.precoSugerido);
}

export default async function PaginaDeVenda() {
  const oferta = await lerOferta();
  const comPreco = oferta.ativa && oferta.renovacao !== null;
  const comTeste = comPreco && oferta.dias > 0;
  const cta = comTeste ? `Testar ${diasGratis(oferta.dias)}` : comPreco ? "Assinar agora" : "Começar agora";
  const ctaFixo = cta;

  return (
    <div className="min-h-screen bg-surface pb-24 md:pb-0">
      {/* ================= Topo ================= */}
      <section className="brand-glow relative overflow-hidden px-4 pb-14 pt-8 text-white">
        <div
          aria-hidden
          className="venda-brilho pointer-events-none absolute -right-24 top-10 h-72 w-72 rounded-full bg-brand-light/25 blur-3xl"
        />
        <div className="relative mx-auto max-w-5xl">
          <div className="flex items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3">
              <Logo variant="dark" size={34} />
              {/* Parceiro: discreto, ao lado da marca. */}
              <span className="flex shrink-0 items-center gap-2 border-l border-white/15 pl-3">
                <span className="hidden text-[10px] font-semibold uppercase leading-tight tracking-wide text-white/50 sm:block">
                  Parceiro
                </span>
                <Image
                  src="/casal-do-acai.png"
                  alt="Casal do Açaí, parceiro"
                  width={40}
                  height={36}
                  className="h-9 w-auto"
                />
              </span>
            </div>
            <Link href="/login" className="text-sm font-semibold text-brand-light hover:text-white">
              Entrar
            </Link>
          </div>

          <div className="mt-12 grid items-center gap-10 md:grid-cols-[1.15fr_1fr]">
            <Revelar>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-brand-light">
                Para quem vende açaí no iFood, 99Food e Keeta
              </p>
              <h1 className="mt-3 text-3xl font-extrabold leading-tight sm:text-5xl">
                Descubra o preço certo de cada copo — e pare de vender no prejuízo.
              </h1>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-white/80">
                Sem planilha e sem entender de CMV. A calculadora soma ingredientes, adicionais
                grátis, a taxa do app e os seus gastos fixos, e entrega o número para digitar no
                cardápio.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-4">
                <Link
                  href="/cadastro"
                  className="venda-pulso flex items-center gap-2 rounded-xl bg-brand-light px-6 py-3.5 text-base font-bold text-accent-ink hover:opacity-90"
                >
                  {cta} <ArrowRight size={18} />
                </Link>
                {comPreco && (
                  <span className="text-sm text-white/80">
                    {resumoOferta(oferta.dias, oferta.renovacao)}
                    <span className="block text-xs text-white/60">
                      Renovação automática · cancele quando quiser
                    </span>
                  </span>
                )}
              </div>
              {comPreco && (
                <div className="mt-8 max-w-md rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10">
                  <p className="mb-3 text-center text-[11px] font-semibold uppercase tracking-wide text-white/60">
                    Como começar
                  </p>
                  <PassosAssinatura atual={0} escuro dias={oferta.dias} />
                </div>
              )}
            </Revelar>

            <Revelar atraso={200}>
              <div className="rounded-2xl bg-white/[0.06] p-6 ring-1 ring-white/15 backdrop-blur">
                <p className="text-[11px] uppercase tracking-wide text-white/60">Exemplo · copo de 300 ml</p>
                <p className="mt-2 text-sm text-white/70">Coloque no iFood a</p>
                <p className="text-5xl font-extrabold leading-none">
                  <ContadorPreco valor={COPO_EXEMPLO.precoSugerido} />
                </p>
                <div className="mt-5 space-y-2 border-t border-white/10 pt-4 text-sm">
                  <div className="flex justify-between">
                    <span className="text-white/70">Custo do copo + aluguel</span>
                    <span className="tabular-nums">{brl(COPO_EXEMPLO.custoTotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-white/70">O iFood fica com</span>
                    <span className="tabular-nums">{brl(TAXA_NO_PRECO)}</span>
                  </div>
                  <div className="flex justify-between font-bold">
                    <span>Sobra para você</span>
                    <span className="tabular-nums text-brand-light">{brl(COPO_EXEMPLO.sobra)}</span>
                  </div>
                </div>
              </div>
            </Revelar>
          </div>
        </div>
      </section>

      {/* ================= Onde o lucro escapa ================= */}
      <section className="px-4 py-14">
        <div className="mx-auto max-w-5xl">
          <Revelar>
            <h2 className="text-xs font-bold uppercase tracking-wide text-brand">O problema</h2>
            <p className="mt-1 text-2xl font-extrabold text-ink sm:text-3xl">
              Onde o lucro escapa sem você ver
            </p>
            <p className="mt-2 max-w-2xl text-sm text-muted">
              Três custos que quase ninguém põe no preço do açaí. Os valores são do exemplo do copo
              de 300 ml — por copo vendido.
            </p>
          </Revelar>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {VAZAMENTOS.map((v, i) => (
              <Revelar key={v.titulo} atraso={i * 120}>
                <div className="h-full rounded-2xl border border-line bg-card p-5">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-loss-soft text-loss">
                    <v.icone size={20} />
                  </span>
                  <p className="mt-4 text-sm font-bold text-ink">{v.titulo}</p>
                  <p className="mt-1 text-3xl font-extrabold tabular-nums text-loss">{brl(v.valor)}</p>
                  <p className="text-[11px] text-muted">por copo</p>
                  <p className="mt-3 text-sm leading-relaxed text-muted">{v.texto}</p>
                </div>
              </Revelar>
            ))}
          </div>
        </div>
      </section>

      {/* ================= Quanto fica na mesa ================= */}
      <section className="bg-card px-4 py-14">
        <div className="mx-auto grid max-w-5xl items-center gap-10 md:grid-cols-2">
          <Revelar>
            <h2 className="text-xs font-bold uppercase tracking-wide text-brand">Faça a conta</h2>
            <p className="mt-1 text-2xl font-extrabold text-ink sm:text-3xl">
              Quanto o preço errado custa por mês
            </p>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              Poucos centavos por copo viram centenas de reais no fim do mês. Mexa no número de
              copos e veja.
            </p>
          </Revelar>
          <Revelar atraso={150}>
            <SimuladorPerda renovacao={comPreco ? oferta.renovacao : null} />
          </Revelar>
        </div>
      </section>

      {/* ================= A conta sendo feita ================= */}
      <section className="px-4 py-14">
        <div className="mx-auto grid max-w-5xl items-center gap-10 md:grid-cols-2">
          <Revelar className="md:order-2">
            <h2 className="text-xs font-bold uppercase tracking-wide text-brand">Veja funcionando</h2>
            <p className="mt-1 text-2xl font-extrabold text-ink sm:text-3xl">
              Do ingrediente ao preço, sem você fazer conta
            </p>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              Você diz quanto vai de cada coisa no copo. A calculadora soma, põe uma folga para a mão
              pesada, divide o aluguel, desconta a taxa do app e arredonda para um preço de cardápio.
            </p>
            <p className="mt-4 flex items-start gap-2 text-sm text-muted">
              <Calculator size={16} className="mt-0.5 shrink-0 text-brand" />
              Começando do zero? Um botão monta o cardápio padrão de açaiteria e você só troca os
              preços.
            </p>
          </Revelar>
          <Revelar atraso={150} className="md:order-1">
            <DemoCalculadora />
          </Revelar>
        </div>
      </section>

      {/* ================= Antes x depois ================= */}
      <section className="bg-card px-4 py-14">
        <div className="mx-auto max-w-5xl">
          <Revelar>
            <p className="text-center text-2xl font-extrabold text-ink sm:text-3xl">
              Do chute ao preço certo
            </p>
          </Revelar>
          <div className="mt-8 grid gap-4 md:grid-cols-2">
            <Revelar>
              <div className="h-full rounded-2xl border border-line bg-surface p-5">
                <p className="text-sm font-bold text-muted">Sem a calculadora</p>
                <ul className="mt-3 space-y-2.5">
                  {ANTES.map((t) => (
                    <li key={t} className="flex gap-2 text-sm text-muted">
                      <X size={16} className="mt-0.5 shrink-0 text-loss" /> {t}
                    </li>
                  ))}
                </ul>
              </div>
            </Revelar>
            <Revelar atraso={150}>
              <div className="h-full rounded-2xl border border-brand/30 bg-brand/5 p-5">
                <p className="text-sm font-bold text-brand">Com a calculadora</p>
                <ul className="mt-3 space-y-2.5">
                  {DEPOIS.map((t) => (
                    <li key={t} className="flex gap-2 text-sm text-ink">
                      <Check size={16} className="mt-0.5 shrink-0 text-profit" /> {t}
                    </li>
                  ))}
                </ul>
              </div>
            </Revelar>
          </div>
        </div>
      </section>

      {/* ================= Como funciona ================= */}
      <section className="px-4 py-14">
        <div className="mx-auto max-w-5xl">
          <Revelar>
            <h2 className="text-xs font-bold uppercase tracking-wide text-brand">Como funciona</h2>
            <p className="mt-1 text-2xl font-extrabold text-ink sm:text-3xl">
              Quatro passos, uns 10 minutos.
            </p>
          </Revelar>
          <ol className="mt-8 grid gap-3 sm:grid-cols-2 md:grid-cols-4">
            {PASSOS.map((p, i) => (
              <Revelar key={p.titulo} atraso={i * 100}>
                <li className="h-full list-none rounded-2xl border border-line bg-card p-4">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand/10 text-brand">
                    <p.icone size={18} />
                  </span>
                  <span className="mt-3 block text-sm font-bold text-ink">
                    {i + 1}. {p.titulo}
                  </span>
                  <span className="mt-0.5 block text-sm text-muted">{p.texto}</span>
                </li>
              </Revelar>
            ))}
          </ol>
        </div>
      </section>

      {/* ================= Bônus ================= */}
      <section className="bg-card px-4 py-14">
        <div className="mx-auto max-w-5xl">
          <Revelar>
            <h2 className="text-xs font-bold uppercase tracking-wide text-brand">Bônus para baixar</h2>
            <p className="mt-1 text-2xl font-extrabold text-ink sm:text-3xl">
              5 materiais que vêm junto
            </p>
            <p className="mt-2 max-w-2xl text-sm text-muted">
              O guia de boas práticas do iFood e os bastidores da operação do Casal do Açaí — da
              montagem do copo ao pico de 850 pedidos.
            </p>
          </Revelar>
          <ul className="mt-8 grid gap-3 md:grid-cols-2">
            {MATERIAIS.map((m, i) => (
              <Revelar key={m.slug} atraso={(i % 2) * 120}>
                <li className="flex h-full list-none gap-3 rounded-2xl border border-line bg-surface p-4">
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
              </Revelar>
            ))}
          </ul>
        </div>
      </section>

      {/* ================= Preço ================= */}
      <section id="preco" className="px-4 py-14">
        <Revelar>
          <div className="mx-auto max-w-md rounded-2xl bg-brand-deep p-6 text-white shadow-xl">
            {comPreco ? (
              <>
                <p className="text-sm text-white/70">Assinatura</p>
                {comTeste ? (
                  <p className="mt-1">
                    <span className="text-4xl font-extrabold text-brand-light">{diasGratis(oferta.dias)}</span>
                  </p>
                ) : null}
                <p className={comTeste ? "mt-2 text-sm text-white/85" : "mt-1"}>
                  {comTeste ? "Depois, " : ""}
                  <strong className={comTeste ? "" : "text-4xl font-extrabold text-brand-light"}>
                    {brl(oferta.renovacao)}/mês
                  </strong>{" "}
                  — menos que{" "}
                  {emCopos(oferta.renovacao!) === 1 ? "1 copo" : `${emCopos(oferta.renovacao!)} copos`} de açaí
                  de 300 ml por mês.
                </p>
                <p className="mt-3 rounded-lg bg-white/[0.06] px-3 py-2 text-xs leading-relaxed text-white/80 ring-1 ring-white/10">
                  {regraRenovacao(oferta.dias, oferta.renovacao)}
                </p>
              </>
            ) : (
              <p className="text-xl font-extrabold">Comece agora.</p>
            )}
            <ul className="mt-5 space-y-2 text-sm text-white/85">
              {[
                "Calculadora completa, no celular e no computador",
                "Cardápio padrão de açaiteria pronto para usar",
                comTeste ? "Guia do iFood + 4 e-books do Casal do Açaí (no 1º pagamento)" : "Guia do iFood + 4 e-books do Casal do Açaí",
                comPreco ? "Cartão de crédito · cancele quando quiser, sem multa" : "Seus dados ficam salvos",
              ].map((t) => (
                <li key={t} className="flex items-center gap-2">
                  <Check size={15} className="shrink-0 text-brand-light" /> {t}
                </li>
              ))}
            </ul>
            {comPreco && (
              <div className="mt-6 border-t border-white/10 pt-5">
                <PassosAssinatura atual={0} escuro dias={oferta.dias} />
              </div>
            )}
            <Link
              href="/cadastro"
              className="venda-pulso mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-brand-light px-5 py-3.5 text-base font-bold text-accent-ink hover:opacity-90"
            >
              {cta} <ArrowRight size={18} />
            </Link>
            {comTeste && (
              <p className="mt-2 text-center text-xs text-white/70">
                Hoje: R$ 0,00 · renovação automática depois do teste · cancele quando quiser
              </p>
            )}
            <p className="mt-3 text-center text-xs text-white/60">
              Já é assinante?{" "}
              <Link href="/login" className="font-semibold text-brand-light hover:text-white">
                Entrar
              </Link>
            </p>
          </div>
        </Revelar>
      </section>

      {/* ================= Perguntas ================= */}
      <section className="bg-card px-4 py-14">
        <div className="mx-auto max-w-3xl">
          <Revelar>
            <p className="text-center text-2xl font-extrabold text-ink sm:text-3xl">Perguntas frequentes</p>
          </Revelar>
          <div className="mt-8 space-y-3">
            {PERGUNTAS.map((q, i) => (
              <Revelar key={q.p} atraso={i * 60}>
                <details className="group rounded-2xl border border-line bg-surface p-4 open:bg-card">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-bold text-ink marker:content-none">
                    {q.p}
                    <span className="shrink-0 text-lg leading-none text-brand transition-transform group-open:rotate-45">
                      +
                    </span>
                  </summary>
                  <p className="mt-2 text-sm leading-relaxed text-muted">{q.r}</p>
                </details>
              </Revelar>
            ))}
          </div>
        </div>
      </section>

      {/* ================= Chamada final ================= */}
      <section className="brand-glow px-4 py-14 text-center text-white">
        <Revelar>
          <p className="mx-auto max-w-xl text-2xl font-extrabold sm:text-3xl">
            Seu próximo copo pode sair com o preço certo.
          </p>
          <Link
            href="/cadastro"
            className="venda-pulso mx-auto mt-6 inline-flex items-center gap-2 rounded-xl bg-brand-light px-6 py-3.5 text-base font-bold text-accent-ink hover:opacity-90"
          >
            {cta} <ArrowRight size={18} />
          </Link>
          {comPreco && (
            <p className="mx-auto mt-3 max-w-md text-xs text-white/70">
              {regraRenovacao(oferta.dias, oferta.renovacao)}
            </p>
          )}
        </Revelar>
      </section>

      <footer className="py-8 text-center text-xs text-muted">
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

      <BotaoFixo texto={ctaFixo} />
    </div>
  );
}
