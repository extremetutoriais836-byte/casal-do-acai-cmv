"use client";

import { useEffect, useState } from "react";
import { BookOpen, Calculator, Check, LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/components/AppContext";
import { brl, dataBR } from "@/lib/format";
import { MATERIAIS } from "@/lib/materiais";
import { PagarAssinatura } from "@/components/PagarAssinatura";
import { PassosAssinatura } from "@/components/PassosAssinatura";

/**
 * Tela que toma o lugar do app quando a cobrança está ligada e a conta não
 * tem assinatura em dia. Dois casos:
 *   - nunca pagou   -> primeira compra: R$ 49,90 pelo primeiro mês
 *   - já pagou      -> a assinatura venceu: renovar por R$ 19,90
 */

const PAGOS = ["CONFIRMED", "RECEIVED", "RECEIVED_IN_CASH"];

export function LiberarAcesso() {
  const { restaurante, config } = useApp();
  const router = useRouter();
  const [jaPagou, setJaPagou] = useState<boolean | null>(null);

  useEffect(() => {
    if (!restaurante) return;
    void (async () => {
      const { count } = await supabase
        .from("compras")
        .select("id", { count: "exact", head: true })
        .eq("restaurante_id", restaurante.id)
        .in("status", PAGOS);
      setJaPagou((count ?? 0) > 0);
    })();
  }, [restaurante]);

  async function sair() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  if (jaPagou === null) {
    return <div className="flex h-64 items-center justify-center text-muted">Carregando…</div>;
  }

  const renovacao = jaPagou;
  const valor = renovacao ? config.precoRenovacao : config.precoPrimeiroMes;

  return (
    <div className="mx-auto max-w-lg">
      {!renovacao && (
        <div className="mb-5 rounded-2xl border border-line bg-card p-4">
          <PassosAssinatura atual={2} />
          <p className="mt-3 text-center text-xs text-muted">
            Conta criada. Falta só o pagamento — assim que ele for confirmado, a calculadora abre
            aqui mesmo.
          </p>
        </div>
      )}
      <div className="overflow-hidden rounded-2xl border border-line bg-card">
        <div className="bg-brand-deep p-6 text-white">
          {renovacao ? (
            <>
              <h1 className="text-2xl font-extrabold leading-tight">Sua assinatura venceu</h1>
              <p className="mt-2 text-sm leading-relaxed text-white/80">
                {restaurante?.acesso_ate
                  ? `Ela valeu até ${dataBR(restaurante.acesso_ate)}. `
                  : ""}
                Renove para voltar a usar a calculadora e baixar os bônus. Seus copos, preços e
                gastos continuam salvos.
              </p>
            </>
          ) : (
            <>
              <p className="text-xs font-bold uppercase tracking-wide text-brand-light">Passo 2 de 3</p>
              <h1 className="text-2xl font-extrabold leading-tight">Assine a calculadora</h1>
              <p className="mt-2 text-sm leading-relaxed text-white/80">
                Descubra quanto custa cada copo e por quanto vender no iFood — e leve junto o
                material bônus.
              </p>
            </>
          )}
          {valor !== null && (
            <p className="mt-4">
              <span className="text-3xl font-extrabold text-accent">{brl(valor)}</span>
              <span className="ml-2 text-sm text-white/70">
                {renovacao ? "por mais 1 mês" : "o primeiro mês"}
              </span>
            </p>
          )}
          {!renovacao && config.precoRenovacao !== null && (
            <p className="mt-1 text-xs text-white/70">
              Depois, renove por {brl(config.precoRenovacao)} por mês, quando quiser.
            </p>
          )}
        </div>

        <div className="p-6">
          <ul className="mb-6 space-y-3 text-sm text-ink">
            <li className="flex gap-3">
              <Calculator size={18} className="mt-0.5 shrink-0 text-brand" />
              <span>
                <strong>Calculadora de CMV</strong> — o preço de cada copo pronto para digitar
                no iFood, com a taxa do app e os seus gastos fixos na conta.
              </span>
            </li>
            <li className="flex gap-3">
              <BookOpen size={18} className="mt-0.5 shrink-0 text-brand" />
              <span>
                <strong>Bônus para baixar:</strong>{" "}
                {MATERIAIS.map((m) => m.titulo).join(", ")}.
              </span>
            </li>
          </ul>

          <PagarAssinatura
            tipo={renovacao ? "renovacao" : "primeira"}
            valor={valor}
            pedirDocumento={!renovacao}
          />

          <ul className="mt-6 space-y-1.5 border-t border-line pt-4 text-xs text-muted">
            {[
              "Sem fidelidade: renova só se quiser",
              "Seus dados ficam salvos mesmo se a assinatura vencer",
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
