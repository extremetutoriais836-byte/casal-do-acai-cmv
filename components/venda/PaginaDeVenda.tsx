import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  BadgePercent,
  BookOpen,
  Building2,
  Calculator,
  Check,
  CircleDollarSign,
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
import { ICONE_NICHO } from "@/components/nav";
import type { Ramo } from "@/lib/exemploVenda";
import { ancoraDoPreco, RAMOS, textosVenda } from "@/lib/venda";
import { falar, VOCABULARIOS } from "@/lib/vocabulario";
import { diasTesteDe } from "@/lib/acesso";
import { diasGratis, regraRenovacao, resumoOferta } from "@/lib/oferta";

/**
 * Página de venda. Os textos e o exemplo vêm de `lib/venda.ts`: gerais em "/"
 * e de um ramo só em "/para/<ramo>".
 *
 * O pagamento precisa de uma conta (é ela que o Asaas libera), então o botão
 * leva ao cadastro, e o cadastro leva direto à tela de pagamento.
 *
 * Os preços vêm de config_app (leitura pública), atualizados a cada minuto,
 * para o admin poder mudar sem novo deploy. Se o banco não responder, a
 * página continua de pé — só sem o preço.
 */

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

/** Perguntas que valem para qualquer ramo; as outras estão em `lib/venda.ts`. */
const PERGUNTAS = [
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
    r: "Não. Seus itens, preços e gastos ficam salvos. Se assinar de novo, está tudo lá.",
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

export async function PaginaDeVenda({ ramo }: { ramo: Ramo | null }) {
  const x = textosVenda(ramo);
  const { exemplo, vocab } = x;
  const t = (texto: string) => falar(vocab, texto);
  const passos = [
    { icone: ShoppingBasket, titulo: "O que você compra", texto: "O preço do pacote. A conta por grama é nossa." },
    { icone: ICONE_NICHO[ramo ?? "outro"], ...x.passoMontagem },
    { icone: Receipt, titulo: "Sua loja", texto: x.passoLoja },
    { icone: TrendingUp, titulo: "Seu preço no iFood", texto: "O número pronto para digitar no cardápio." },
  ];
  const vazamentos = [
    { icone: CircleDollarSign, ...exemplo.vazamento },
    {
      icone: BadgePercent,
      titulo: "Taxa do iFood esquecida",
      valor: exemplo.taxaNoPreco,
      texto: "É o que o app fica de cada venda. Quem não põe no preço descobre no repasse.",
    },
    {
      icone: Building2,
      titulo: "Aluguel fora do preço",
      valor: exemplo.r.fixoPorCopo,
      texto: t("Luz, aluguel e ajudante também são custo d{o|a} {copo} — divididos pelo que você vende."),
    },
  ];
  const oferta = await lerOferta();
  const comPreco = oferta.ativa && oferta.renovacao !== null;
  const comTeste = comPreco && oferta.dias > 0;
  const cta = comTeste ? `Testar ${diasGratis(oferta.dias)}` : comPreco ? "Assinar agora" : "Começar agora";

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
                {x.publico}
              </p>
              <h1 className="mt-3 text-3xl font-extrabold leading-tight sm:text-5xl">
                {x.manchete}
              </h1>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-white/80">
                {x.apoio}
              </p>
              <nav aria-label="O que você vende?" className="mt-6 flex flex-wrap items-center gap-2 text-sm">
                <span className="mr-1 text-white/70">O que você vende?</span>
                {RAMOS.map((r) => (
                  <Link
                    key={r.slug}
                    href={`/para/${r.slug}`}
                    aria-current={r.ramo === ramo ? "page" : undefined}
                    className={`rounded-full px-3.5 py-1.5 font-semibold ring-1 ${
                      r.ramo === ramo ? "bg-white text-brand-deep ring-white" : "text-white ring-white/25 hover:bg-white/10"
                    }`}
                  >
                    {VOCABULARIOS[r.ramo].opcao}
                  </Link>
                ))}
              </nav>
              <div className="mt-8 flex flex-wrap items-center gap-4">
                <Link
                  href={x.cadastro}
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
                <p className="text-[11px] uppercase tracking-wide text-white/60">Exemplo · {exemplo.rotulo}</p>
                <p className="mt-2 text-sm text-white/70">Coloque no iFood a</p>
                <p className="text-5xl font-extrabold leading-none">
                  <ContadorPreco valor={exemplo.r.precoSugerido} />
                </p>
                <div className="mt-5 space-y-2 border-t border-white/10 pt-4 text-sm">
                  <div className="flex justify-between">
                    <span className="text-white/70">{t("Custo d{o|a} {copo} + aluguel")}</span>
                    <span className="tabular-nums">{brl(exemplo.r.custoTotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-white/70">O iFood fica com</span>
                    <span className="tabular-nums">{brl(exemplo.taxaNoPreco)}</span>
                  </div>
                  <div className="flex justify-between font-bold">
                    <span>Sobra para você</span>
                    <span className="tabular-nums text-brand-light">{brl(exemplo.r.sobra)}</span>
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
              {x.problema} Os valores são do exemplo: {exemplo.nome}, por {vocab.copo} {t("{vendido|vendida}")}.
            </p>
          </Revelar>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {vazamentos.map((v, i) => (
              <Revelar key={v.titulo} atraso={i * 120}>
                <div className="h-full rounded-2xl border border-line bg-card p-5">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-loss-soft text-loss">
                    <v.icone size={20} />
                  </span>
                  <p className="mt-4 text-sm font-bold text-ink">{v.titulo}</p>
                  <p className="mt-1 text-3xl font-extrabold tabular-nums text-loss">{brl(v.valor)}</p>
                  <p className="text-[11px] text-muted">por {vocab.copo}</p>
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
              Pouco dinheiro por venda vira centenas de reais no fim do mês. Mexa no número de {vocab.copos} e veja.
            </p>
          </Revelar>
          <Revelar atraso={150}>
            <SimuladorPerda
              renovacao={comPreco ? oferta.renovacao : null}
              exemplo={exemplo.nome}
              precoCerto={exemplo.r.precoSugerido}
              precoNoChute={exemplo.precoNoChute}
              perda={exemplo.perdaPorItem}
              copo={vocab.copo}
              copos={vocab.copos}
              feminino={vocab.feminino}
            />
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
              {t("Você diz quanto vai de cada coisa n{o|a} {copo}.")} A calculadora soma, põe uma folga para a mão
              pesada, divide o aluguel, desconta a taxa do app e arredonda para um preço de cardápio.
            </p>
            <p className="mt-4 flex items-start gap-2 text-sm text-muted">
              <Calculator size={16} className="mt-0.5 shrink-0 text-brand" />
              Começando do zero? {x.cardapioPronto}
            </p>
          </Revelar>
          <Revelar atraso={150} className="md:order-1">
            <DemoCalculadora
              rotulo={exemplo.rotulo}
              linhas={exemplo.linhas}
              custoTotal={exemplo.r.custoTotal}
              taxa={exemplo.r.taxa}
              taxaNoPreco={exemplo.taxaNoPreco}
              preco={exemplo.r.precoSugerido}
              sobra={exemplo.r.sobra}
              custoDe={t("Custo total d{o|a} {copo}")}
              emCada={t("em cada {copo}")}
            />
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
                  {x.antes.map((linha) => (
                    <li key={linha} className="flex gap-2 text-sm text-muted">
                      <X size={16} className="mt-0.5 shrink-0 text-loss" /> {linha}
                    </li>
                  ))}
                </ul>
              </div>
            </Revelar>
            <Revelar atraso={150}>
              <div className="h-full rounded-2xl border border-brand/30 bg-brand/5 p-5">
                <p className="text-sm font-bold text-brand">Com a calculadora</p>
                <ul className="mt-3 space-y-2.5">
                  {x.depois.map((linha) => (
                    <li key={linha} className="flex gap-2 text-sm text-ink">
                      <Check size={16} className="mt-0.5 shrink-0 text-profit" /> {linha}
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
            {passos.map((p, i) => (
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
              {x.bonusApoio}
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
                  — {ancoraDoPreco(oferta.renovacao!, exemplo, vocab)}.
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
                "Cardápio pronto de açaí, hambúrguer, marmita ou pizza",
                comTeste ? `${x.bonusLinha}, no 1º pagamento` : x.bonusLinha,
                comPreco ? "Cartão de crédito · cancele quando quiser, sem multa" : "Seus dados ficam salvos",
              ].map((linha) => (
                <li key={linha} className="flex items-center gap-2">
                  <Check size={15} className="shrink-0 text-brand-light" /> {linha}
                </li>
              ))}
            </ul>
            {comPreco && (
              <div className="mt-6 border-t border-white/10 pt-5">
                <PassosAssinatura atual={0} escuro dias={oferta.dias} />
              </div>
            )}
            <Link
              href={x.cadastro}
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
            {[...x.perguntas, ...PERGUNTAS].map((q, i) => (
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
            {x.final}
          </p>
          <Link
            href={x.cadastro}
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

      <BotaoFixo texto={cta} href={x.cadastro} />
    </div>
  );
}
