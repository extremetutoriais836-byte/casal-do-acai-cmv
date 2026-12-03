"use client";

import { useEffect, useState } from "react";
import { BookOpen, Calculator, Check, ExternalLink, LogOut, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/components/AppContext";
import { brl, documentoValido, mascaraDocumento } from "@/lib/format";
import { MATERIAIS } from "@/lib/materiais";
import { Logo } from "@/components/Logo";

/**
 * Tela de compra. Aparece no lugar do app quando a cobrança está ligada e a
 * conta ainda não pagou.
 *
 * O pagamento acontece na página do Asaas (Pix, boleto ou cartão). Esta tela
 * só pede o CPF/CNPJ, que o Asaas exige, abre o pagamento numa aba nova e
 * fica esperando: quando o webhook confirma, o app abre sozinho.
 */

const INTERVALO_MS = 5000;

export function LiberarAcesso() {
  const { restaurante, config, recarregarRestaurante } = useApp();
  const router = useRouter();

  const [documento, setDocumento] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [invoiceUrl, setInvoiceUrl] = useState<string | null>(null);
  const [verificando, setVerificando] = useState(false);

  // Cobrança já aberta numa visita anterior? Retoma em vez de pedir de novo.
  useEffect(() => {
    if (!restaurante) return;
    void (async () => {
      const { data } = await supabase
        .from("compras")
        .select("invoice_url")
        .eq("restaurante_id", restaurante.id)
        .eq("status", "PENDING")
        .order("criado_em", { ascending: false })
        .limit(1);
      const url = (data as { invoice_url: string | null }[] | null)?.[0]?.invoice_url;
      if (url) setInvoiceUrl(url);
    })();
  }, [restaurante]);

  // Esperando o pagamento: confere de tempos em tempos. Quando o webhook
  // libera, o restaurante recarregado tira esta tela do caminho.
  useEffect(() => {
    if (!invoiceUrl) return;
    const t = setInterval(() => void recarregarRestaurante(), INTERVALO_MS);
    return () => clearInterval(t);
  }, [invoiceUrl, recarregarRestaurante]);

  async function pagar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    if (!documentoValido(documento)) {
      setErro("CPF ou CNPJ inválido. Confira os números.");
      return;
    }

    // Abre a aba JÁ, dentro do clique: aberta depois do `await`, o
    // navegador a trataria como pop-up e bloquearia.
    const aba = window.open("", "_blank");
    setEnviando(true);
    try {
      const resp = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documento }),
      });
      const dados = (await resp.json().catch(() => ({}))) as {
        invoiceUrl?: string;
        liberado?: boolean;
        erro?: string;
      };
      if (dados.liberado) {
        aba?.close();
        await recarregarRestaurante();
        return;
      }
      if (!resp.ok || !dados.invoiceUrl) {
        aba?.close();
        setErro(dados.erro ?? "Não foi possível abrir o pagamento. Tente de novo.");
        return;
      }
      setInvoiceUrl(dados.invoiceUrl);
      if (aba) aba.location.href = dados.invoiceUrl;
      else window.location.href = dados.invoiceUrl; // pop-up bloqueado: vai na mesma aba
    } catch {
      aba?.close();
      setErro("Sem conexão. Confira sua internet e tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  async function verificarAgora() {
    setVerificando(true);
    await recarregarRestaurante();
    setVerificando(false);
  }

  async function sair() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  const preco = config.precoAcesso;

  return (
    <div className="mx-auto max-w-lg">
      <div className="mb-6 flex justify-center">
        <Logo size={36} />
      </div>

      <div className="overflow-hidden rounded-2xl border border-line bg-card">
        <div className="bg-brand-deep p-6 text-white">
          <h1 className="text-2xl font-extrabold leading-tight">Libere sua calculadora</h1>
          <p className="mt-2 text-sm leading-relaxed text-white/80">
            Descubra quanto custa cada copo e por quanto vender no iFood — e leve junto o
            material bônus.
          </p>
          {preco !== null && (
            <p className="mt-4">
              <span className="text-3xl font-extrabold text-accent">{brl(preco)}</span>
              <span className="ml-2 text-sm text-white/70">pagamento único · acesso vitalício</span>
            </p>
          )}
        </div>

        <div className="p-6">
          <ul className="space-y-3 text-sm text-ink">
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

          {preco === null ? (
            <p className="mt-6 rounded-lg bg-surface px-4 py-3 text-sm text-muted ring-1 ring-line">
              As vendas abrem em breve. Se você já pagou, fale com o suporte.
            </p>
          ) : invoiceUrl ? (
            <div className="mt-6 rounded-xl bg-surface p-4 ring-1 ring-line">
              <p className="text-sm font-semibold text-ink">Aguardando a confirmação do pagamento</p>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                Assim que o pagamento for confirmado, a calculadora abre sozinha nesta tela.
                Pix e cartão confirmam em instantes; boleto, em até 3 dias úteis.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <a
                  href={invoiceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-vivid"
                >
                  Abrir o pagamento <ExternalLink size={14} />
                </a>
                <button
                  onClick={() => void verificarAgora()}
                  disabled={verificando}
                  className="rounded-lg bg-card px-4 py-2.5 text-sm font-semibold text-brand ring-1 ring-line hover:bg-line/40 disabled:opacity-60"
                >
                  {verificando ? "Verificando…" : "Já paguei — verificar agora"}
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={pagar} className="mt-6">
              <label className="block">
                <span className="block text-sm font-medium text-ink">CPF ou CNPJ</span>
                <span className="block text-xs text-muted">
                  O Asaas, que processa o pagamento, exige o documento de quem compra.
                </span>
                <input
                  inputMode="numeric"
                  autoComplete="off"
                  value={documento}
                  onChange={(e) => setDocumento(mascaraDocumento(e.target.value))}
                  placeholder="000.000.000-00"
                  className="mt-2 w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                />
              </label>

              {erro && <p className="mt-3 text-sm font-medium text-loss">{erro}</p>}

              <button
                type="submit"
                disabled={enviando}
                className="mt-4 w-full rounded-xl bg-brand px-5 py-3.5 text-base font-bold text-white transition-colors hover:bg-brand-vivid disabled:opacity-60"
              >
                {enviando ? "Abrindo o pagamento…" : "Pagar com Pix, boleto ou cartão"}
              </button>
              <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-muted">
                <ShieldCheck size={13} /> Pagamento seguro pelo Asaas. Nenhum dado de cartão
                passa por aqui.
              </p>
            </form>
          )}

          <ul className="mt-6 space-y-1.5 border-t border-line pt-4 text-xs text-muted">
            {["Sem mensalidade", "Seus dados ficam salvos na sua conta", "Use no celular e no computador"].map(
              (t) => (
                <li key={t} className="flex items-center gap-2">
                  <Check size={13} className="text-profit" /> {t}
                </li>
              )
            )}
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
