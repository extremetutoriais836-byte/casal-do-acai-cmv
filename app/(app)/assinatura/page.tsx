"use client";

import { useEffect, useState } from "react";
import { CalendarCheck2, Gift } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/components/AppContext";
import { brl, dataBR } from "@/lib/format";
import { diasRestantes } from "@/lib/acesso";
import { PageTitulo, Card, Vazio } from "@/components/ui";
import { PagarAssinatura } from "@/components/PagarAssinatura";

/**
 * "Minha assinatura" — até quando vale, renovar, e o histórico.
 * Renovar antes de vencer soma o mês novo ao que falta.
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
  OVERDUE: { texto: "vencida sem pagamento", cor: "text-muted" },
  REFUNDED: { texto: "estornada", cor: "text-loss" },
};

export default function AssinaturaPage() {
  const { restaurante, config } = useApp();
  const [compras, setCompras] = useState<Compra[] | null>(null);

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
    // recarrega quando a validade muda (pagamento confirmado)
  }, [restaurante]);

  if (!restaurante) return null;

  const cortesia = restaurante.acesso === "liberado";
  const dias = diasRestantes(restaurante.acesso_ate);

  return (
    <>
      <PageTitulo titulo="Minha assinatura" subtitulo="Até quando vale, renovar e o histórico de pagamentos." />

      <Card className="mb-4">
        {!config.cobrancaAtiva ? (
          <Situacao icone={<Gift size={20} />} titulo="Seu acesso está liberado.">
            Aproveite a calculadora e os bônus.
          </Situacao>
        ) : cortesia ? (
          <Situacao icone={<Gift size={20} />} titulo="Acesso de cortesia, sem prazo.">
            Você não precisa renovar.
          </Situacao>
        ) : (
          <Situacao
            icone={<CalendarCheck2 size={20} />}
            titulo={
              restaurante.acesso_ate
                ? `Válida até ${dataBR(restaurante.acesso_ate)}`
                : "Ainda sem assinatura"
            }
          >
            {dias === null
              ? "Assine para usar a calculadora."
              : dias < 0
                ? "Venceu. Renove para voltar a usar."
                : dias === 0
                  ? "Vence hoje."
                  : `Faltam ${dias} ${dias === 1 ? "dia" : "dias"}.`}
          </Situacao>
        )}
      </Card>

      {config.cobrancaAtiva && !cortesia && (
        <Card className="mb-4">
          <h2 className="text-sm font-bold text-ink">Renovar</h2>
          <p className="mb-4 mt-1 text-xs leading-relaxed text-muted">
            {config.precoRenovacao !== null ? `${brl(config.precoRenovacao)} por mais 1 mês. ` : ""}
            Renovando antes de vencer você não perde nenhum dia: o mês novo começa quando o atual
            termina.
          </p>
          <PagarAssinatura tipo="renovacao" valor={config.precoRenovacao} pedirDocumento={false} />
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
                    {c.tipo === "primeira" ? "Primeiro mês" : "Renovação de 1 mês"}
                  </p>
                  <p className="text-xs text-muted">{dataBR(c.criado_em)}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-sm font-semibold text-ink">{brl(Number(c.valor))}</p>
                  {c.status === "PENDING" && c.invoice_url ? (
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
