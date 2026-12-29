"use client";

import { useEffect, useState } from "react";
import { CalendarCheck2, CreditCard, Gift, RefreshCw, XCircle } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/components/AppContext";
import { brl, dataBR } from "@/lib/format";
import { diasRestantes } from "@/lib/acesso";
import { mensal } from "@/lib/oferta";
import { PageTitulo, Card, Vazio } from "@/components/ui";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { AssinarCartao } from "@/components/AssinarCartao";

/**
 * "Minha assinatura": a situação (teste, ativa, cancelada), o cartão, o
 * botão de cancelar — sempre à vista — e o histórico de pagamentos.
 */

interface Compra {
  id: string;
  criado_em: string;
  tipo: string;
  valor: number;
  status: string;
  invoice_url: string | null;
}

const STATUS: Record<string, { texto: string; cor: string }> = {
  PENDING: { texto: "aguardando pagamento", cor: "text-warn" },
  CONFIRMED: { texto: "pago", cor: "text-profit" },
  RECEIVED: { texto: "pago", cor: "text-profit" },
  RECEIVED_IN_CASH: { texto: "pago", cor: "text-profit" },
  OVERDUE: { texto: "não paga", cor: "text-loss" },
  REFUNDED: { texto: "estornada", cor: "text-loss" },
};

const EM_ABERTO = new Set(["PENDING", "OVERDUE"]);

/** A cobrança do mês sai no dia anterior ao fim do acesso (1 dia de folga). */
function proximaCobranca(acessoAte: string | null): string | null {
  if (!acessoAte) return null;
  return new Date(new Date(acessoAte).getTime() - 86_400_000).toISOString();
}

export default function AssinaturaPage() {
  const { restaurante, config, recarregarRestaurante } = useApp();
  const [compras, setCompras] = useState<Compra[] | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => {
    if (!restaurante) return;
    void (async () => {
      const { data } = await supabase
        .from("compras")
        .select("id, criado_em, tipo, valor, status, invoice_url")
        .eq("restaurante_id", restaurante.id)
        .order("criado_em", { ascending: false });
      setCompras((data as Compra[]) ?? []);
    })();
  }, [restaurante]);

  if (!restaurante) return null;

  async function cancelar() {
    setConfirmando(false);
    setCancelando(true);
    setMsg(null);
    try {
      const resp = await fetch("/api/assinatura/cancelar", { method: "POST" });
      const dados = (await resp.json().catch(() => ({}))) as { ok?: boolean; ate?: string | null; erro?: string };
      if (!resp.ok || !dados.ok) {
        setMsg({ ok: false, texto: dados.erro ?? "Não foi possível cancelar agora. Tente de novo." });
        return;
      }
      setMsg({
        ok: true,
        texto: `Assinatura cancelada. Nada mais será cobrado${dados.ate ? ` e você usa até ${dataBR(dados.ate)}` : ""}.`,
      });
      await recarregarRestaurante();
    } catch {
      setMsg({ ok: false, texto: "Sem conexão. Tente de novo." });
    } finally {
      setCancelando(false);
    }
  }

  const cortesia = restaurante.acesso === "liberado";
  const status = restaurante.assinatura_status;
  const dias = diasRestantes(restaurante.acesso_ate);
  const valendo = dias !== null && dias >= 0;
  const jaPagou = (compras ?? []).some((c) => ["CONFIRMED", "RECEIVED", "RECEIVED_IN_CASH"].includes(c.status));
  // Está com dias dados pelo painel e nunca pagou nem testou: a cobrança só
  // começa quando esses dias acabarem.
  const comTeste = config.diasTeste > 0 && !jaPagou && !restaurante.teste_ate && compras !== null;
  const cartao = restaurante.cartao_final
    ? `${restaurante.cartao_bandeira ? `${restaurante.cartao_bandeira.toLowerCase()} ` : ""}final ${restaurante.cartao_final}`
    : "cadastrado";
  const podeAssinar =
    config.cobrancaAtiva && !cortesia && (status === null || status === "cancelada" || !valendo);

  return (
    <>
      <PageTitulo titulo="Minha assinatura" subtitulo="Situação, cartão, cancelamento e pagamentos." />

      <Card className="mb-4">
        {!config.cobrancaAtiva ? (
          <Situacao icone={<Gift size={20} />} titulo="Seu acesso está liberado.">
            Aproveite a calculadora e os bônus.
          </Situacao>
        ) : cortesia ? (
          <Situacao icone={<Gift size={20} />} titulo="Acesso de cortesia, sem prazo.">
            Você não precisa assinar nem renovar.
          </Situacao>
        ) : status === "teste" && valendo ? (
          <Situacao icone={<Gift size={20} />} titulo={`Teste grátis até ${dataBR(restaurante.teste_ate)}`}>
            Em <strong>{dataBR(restaurante.teste_ate)}</strong> cobramos a 1ª mensalidade de{" "}
            <strong>{mensal(config.precoRenovacao)}</strong> no cartão {cartao}. Depois, a renovação é
            automática todo mês. Cancele antes e nada é cobrado.
          </Situacao>
        ) : status === "ativa" && valendo ? (
          <Situacao icone={<RefreshCw size={20} />} titulo="Assinatura ativa — renova sozinha todo mês">
            {mensal(config.precoRenovacao)} no cartão {cartao}. Próxima cobrança por volta de{" "}
            <strong>{dataBR(proximaCobranca(restaurante.acesso_ate))}</strong>.
          </Situacao>
        ) : status === "cancelada" && valendo ? (
          <Situacao icone={<XCircle size={20} />} titulo={`Cancelada — você usa até ${dataBR(restaurante.acesso_ate)}`}>
            Nada mais será cobrado. Quer voltar? Assine de novo abaixo quando quiser.
          </Situacao>
        ) : (
          <Situacao
            icone={<CalendarCheck2 size={20} />}
            titulo={restaurante.acesso_ate ? `Válida até ${dataBR(restaurante.acesso_ate)}` : "Ainda sem assinatura"}
          >
            {dias === null
              ? "Assine para usar a calculadora."
              : dias < 0
                ? "Acabou. Assine para voltar a usar."
                : dias === 0
                  ? "Acaba hoje. Ative a renovação automática para não perder o acesso."
                  : `Faltam ${dias} ${dias === 1 ? "dia" : "dias"}. Ative a renovação automática para não ter que lembrar.`}
          </Situacao>
        )}

        {config.cobrancaAtiva && !cortesia && (status === "teste" || status === "ativa") && valendo && (
          <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line pt-4">
            <span className="flex items-center gap-1.5 text-xs text-muted">
              <CreditCard size={14} /> Cartão {cartao}
            </span>
            <button
              onClick={() => setConfirmando(true)}
              disabled={cancelando}
              className="ml-auto rounded-lg px-3 py-2 text-sm font-semibold text-loss ring-1 ring-loss/30 hover:bg-loss-soft disabled:opacity-60"
            >
              {cancelando ? "Cancelando…" : "Cancelar assinatura"}
            </button>
          </div>
        )}
        {msg && <p className={`mt-3 text-sm font-medium ${msg.ok ? "text-profit" : "text-loss"}`}>{msg.texto}</p>}
      </Card>

      {podeAssinar && (
        <Card className="mb-4">
          <h2 className="text-sm font-bold text-ink">
            {status === "cancelada" || status === "ativa" || jaPagou ? "Assinar de novo" : "Ativar a renovação automática"}
          </h2>
          <p className="mb-4 mt-1 text-xs leading-relaxed text-muted">
            {comTeste
              ? `${mensal(config.precoRenovacao)}, cobrado só depois que os seus dias grátis acabarem.`
              : valendo
                ? `${mensal(config.precoRenovacao)}, cobrado só quando o seu acesso atual acabar.`
                : `${mensal(config.precoRenovacao)}, cobrado agora no cartão.`}
          </p>
          <AssinarCartao key={String(comTeste)} comTeste={comTeste} />
        </Card>
      )}

      <h2 className="mb-2 mt-6 text-xs font-bold uppercase tracking-wide text-brand">Pagamentos</h2>
      {compras === null ? (
        <p className="text-sm text-muted">Carregando…</p>
      ) : compras.length === 0 ? (
        <Vazio>Nenhum pagamento ainda.</Vazio>
      ) : (
        <ul className="divide-y divide-line rounded-2xl border border-line bg-card">
          {compras.map((c) => {
            const st = STATUS[c.status] ?? { texto: c.status.toLowerCase(), cor: "text-muted" };
            return (
              <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink">
                    {c.tipo === "primeira" ? "Primeiro pagamento" : "Mensalidade"}
                  </p>
                  <p className="text-xs text-muted">{dataBR(c.criado_em)}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-sm font-semibold text-ink">{brl(Number(c.valor))}</p>
                  {EM_ABERTO.has(c.status) && c.invoice_url ? (
                    <a
                      href={c.invoice_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-semibold text-brand underline"
                    >
                      pagar agora
                    </a>
                  ) : (
                    <p className={`text-xs font-medium ${st.cor}`}>{st.texto}</p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        aberto={confirmando}
        titulo="Cancelar a assinatura?"
        mensagem={
          status === "teste"
            ? `Nada será cobrado. Você continua usando até ${dataBR(restaurante.teste_ate)}, e seus dados ficam salvos.`
            : `Nada mais será cobrado. Você continua usando até ${dataBR(restaurante.acesso_ate)}, e seus dados ficam salvos.`
        }
        confirmarLabel="Cancelar assinatura"
        onConfirmar={() => void cancelar()}
        onCancelar={() => setConfirmando(false)}
      />
    </>
  );
}

function Situacao({
  icone,
  titulo,
  children,
}: {
  icone: React.ReactNode;
  titulo: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
        {icone}
      </span>
      <div>
        <p className="font-bold text-ink">{titulo}</p>
        <p className="mt-0.5 text-sm text-muted">{children}</p>
      </div>
    </div>
  );
}
