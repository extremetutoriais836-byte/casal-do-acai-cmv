"use client";

import { useEffect, useState } from "react";
import { BookOpen, Calculator, Check, ExternalLink, LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { useApp, useVocab } from "@/components/AppContext";
import { dataBR } from "@/lib/format";
import { MATERIAIS } from "@/lib/materiais";
import { diasGratis, mensal } from "@/lib/oferta";
import { AssinarCartao } from "@/components/AssinarCartao";
import { PassosAssinatura } from "@/components/PassosAssinatura";

/**
 * Tela que toma o lugar do app quando a cobrança está ligada e a conta não
 * tem acesso. Casos:
 *   - conta nova (nunca pagou nem testou) -> cadastra o cartão e ganha os
 *     dias grátis na hora
 *   - teste ou assinatura acabou          -> assina de novo (cobra na hora)
 *     ou paga a mensalidade em aberto (Pix/boleto/cartão no Asaas)
 */

const PAGOS = ["CONFIRMED", "RECEIVED", "RECEIVED_IN_CASH"];

export function LiberarAcesso() {
  const { restaurante, config } = useApp();
  const { v, t } = useVocab();
  const router = useRouter();
  const [situacao, setSituacao] = useState<{ jaPagou: boolean; emAberto: string | null } | null>(null);

  useEffect(() => {
    if (!restaurante) return;
    void (async () => {
      const [{ count }, { data: abertas }] = await Promise.all([
        supabase
          .from("compras")
          .select("id", { count: "exact", head: true })
          .eq("restaurante_id", restaurante.id)
          .in("status", PAGOS),
        supabase
          .from("compras")
          .select("invoice_url")
          .eq("restaurante_id", restaurante.id)
          .in("status", ["PENDING", "OVERDUE"])
          .not("invoice_url", "is", null)
          .order("criado_em", { ascending: false })
          .limit(1),
      ]);
      setSituacao({
        jaPagou: (count ?? 0) > 0,
        emAberto: (abertas as { invoice_url: string }[] | null)?.[0]?.invoice_url ?? null,
      });
    })();
  }, [restaurante]);

  async function sair() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  if (!situacao || !restaurante) {
    return <div className="flex h-64 items-center justify-center text-muted">Carregando…</div>;
  }

  const contaNova = !situacao.jaPagou && !restaurante.teste_ate;
  const comTeste = contaNova && config.diasTeste > 0;
  const valor = config.precoRenovacao;
  const testeAcabou = Boolean(restaurante.teste_ate) && !situacao.jaPagou;

  return (
    <div className="mx-auto max-w-lg">
      {contaNova && (
        <div className="mb-5 rounded-2xl border border-line bg-card p-4">
          <PassosAssinatura atual={2} dias={config.diasTeste} />
          <p className="mt-3 text-center text-xs text-muted">
            Conta criada. Falta cadastrar o cartão — {comTeste ? "hoje não é cobrado nada e " : ""}a
            calculadora abre na hora.
          </p>
        </div>
      )}
      <div className="overflow-hidden rounded-2xl border border-line bg-card">
        <div className="bg-brand-deep p-6 text-white">
          {contaNova ? (
            <>
              <p className="text-xs font-bold uppercase tracking-wide text-brand-light">Passo 2 de 3</p>
              <h1 className="text-2xl font-extrabold leading-tight">
                {comTeste ? `Comece seus ${diasGratis(config.diasTeste)}` : "Assine a calculadora"}
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-white/80">
                {t("Descubra quanto custa cada {copo} e por quanto vender no iFood, na 99Food ou na Keeta.")}
              </p>
            </>
          ) : (
            <>
              <h1 className="text-2xl font-extrabold leading-tight">
                {testeAcabou ? "Seu teste grátis terminou" : "Sua assinatura acabou"}
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-white/80">
                {restaurante.acesso_ate ? `O acesso valeu até ${dataBR(restaurante.acesso_ate)}. ` : ""}
                {t("Assine para voltar a usar a calculadora. {Seus|Suas} {copos}, preços e gastos continuam salvos.")}
              </p>
            </>
          )}
          <p className="mt-4">
            {comTeste ? (
              <>
                <span className="text-3xl font-extrabold text-accent">R$ 0,00</span>
                <span className="ml-2 text-sm text-white/70">hoje</span>
              </>
            ) : (
              <span className="text-3xl font-extrabold text-accent">{mensal(valor)}</span>
            )}
          </p>
          <p className="mt-1 text-xs text-white/80">
            {comTeste
              ? `Depois dos ${diasGratis(config.diasTeste)}: ${mensal(valor)}, com renovação automática. Cancele quando quiser.`
              : "Renovação automática todo mês. Cancele quando quiser."}
          </p>
        </div>

        <div className="p-6">
          <ul className="mb-6 space-y-3 text-sm text-ink">
            <li className="flex gap-3">
              <Calculator size={18} className="mt-0.5 shrink-0 text-brand" />
              <span>
                <strong>Calculadora de CMV completa</strong> — {t("o preço de cada {copo}")} pronto para digitar
                no app de delivery, com a taxa dele e os seus gastos fixos na conta.
              </span>
            </li>
            <li className="flex gap-3">
              <BookOpen size={18} className="mt-0.5 shrink-0 text-brand" />
              <span>
                <strong>Bônus para baixar</strong> ({MATERIAIS.map((m) => m.titulo).join(", ")})
                {situacao.jaPagou ? "." : " — liberados no 1º pagamento."}
                {v.nicho !== "acaiteria" && " Os e-books têm exemplos de açaí."}
              </span>
            </li>
          </ul>

          {situacao.emAberto && !contaNova && (
            <div className="mb-6 rounded-xl bg-warn-soft p-4 ring-1 ring-warn/30">
              <p className="text-sm font-semibold text-ink">Tem uma mensalidade em aberto</p>
              <p className="mt-1 text-xs text-muted">
                O cartão pode ter sido recusado. Pague por Pix, boleto ou outro cartão na página do Asaas —
                o acesso volta assim que o pagamento confirmar.
              </p>
              <a
                href={situacao.emAberto}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-vivid"
              >
                Pagar a mensalidade <ExternalLink size={14} />
              </a>
              <p className="mt-3 text-xs text-muted">Ou cadastre outro cartão abaixo.</p>
            </div>
          )}

          <AssinarCartao comTeste={comTeste} />

          <ul className="mt-6 space-y-1.5 border-t border-line pt-4 text-xs text-muted">
            {[
              "Cancele a qualquer momento, sem multa e sem fidelidade",
              "Seus dados ficam salvos mesmo se a assinatura acabar",
              "Use no celular e no computador",
            ].map((t) => (
              <li key={t} className="flex items-center gap-2">
                <Check size={13} className="text-profit" /> {t}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <button
        onClick={() => void sair()}
        className="mx-auto mt-6 flex items-center gap-1.5 text-sm text-muted hover:text-ink"
      >
        <LogOut size={14} /> Sair
      </button>
    </div>
  );
}
