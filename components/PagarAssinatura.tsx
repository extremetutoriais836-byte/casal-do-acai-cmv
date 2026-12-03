"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, ShieldCheck } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/components/AppContext";
import { brl, dataBR, documentoValido, mascaraDocumento } from "@/lib/format";
import type { TipoCompra } from "@/lib/acesso";

/**
 * Pagar o próximo mês: a primeira compra ou uma renovação. Usado pela tela
 * de compra (quem não tem acesso) e por "Minha assinatura" (renovar antes
 * de vencer).
 *
 * O preço mostrado aqui é só informativo — quem decide o valor cobrado é o
 * servidor (/api/checkout). O pagamento acontece na página do Asaas, numa
 * aba nova; esta tela fica conferindo e avisa quando o mês entrou.
 */

const INTERVALO_MS = 5000;

export function PagarAssinatura({
  tipo,
  valor,
  pedirDocumento,
}: {
  tipo: TipoCompra;
  valor: number | null;
  /** Só na primeira compra: o Asaas exige CPF/CNPJ para criar o cliente. */
  pedirDocumento: boolean;
}) {
  const { restaurante, recarregarRestaurante } = useApp();
  const [documento, setDocumento] = useState("");
  const [mostrarDocumento, setMostrarDocumento] = useState(pedirDocumento);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [invoiceUrl, setInvoiceUrl] = useState<string | null>(null);
  const [verificando, setVerificando] = useState(false);

  // Validade no momento em que a pessoa foi pagar: quando mudar, o mês
  // entrou. `undefined` = ainda não foi pagar.
  const [validadeAntes, setValidadeAntes] = useState<string | null | undefined>(undefined);
  const validadeAgora = restaurante?.acesso_ate ?? null;
  const confirmado =
    invoiceUrl !== null && validadeAntes !== undefined && validadeAgora !== validadeAntes;

  // Cobrança deste tipo já aberta numa visita anterior? Retoma.
  useEffect(() => {
    if (!restaurante) return;
    void (async () => {
      const { data } = await supabase
        .from("compras")
        .select("invoice_url")
        .eq("restaurante_id", restaurante.id)
        .eq("status", "PENDING")
        .eq("tipo", tipo)
        .order("criado_em", { ascending: false })
        .limit(1);
      const url = (data as { invoice_url: string | null }[] | null)?.[0]?.invoice_url;
      if (url) {
        setValidadeAntes(restaurante.acesso_ate);
        setInvoiceUrl(url);
      }
    })();
    // Só no carregamento: depois disso o estado é desta tela.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restaurante?.id, tipo]);

  // Esperando o pagamento: confere de tempos em tempos.
  useEffect(() => {
    if (!invoiceUrl || confirmado) return;
    const t = setInterval(() => void recarregarRestaurante(), INTERVALO_MS);
    return () => clearInterval(t);
  }, [invoiceUrl, confirmado, recarregarRestaurante]);

  async function pagar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    if (mostrarDocumento && !documentoValido(documento)) {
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
        body: JSON.stringify({ documento: mostrarDocumento ? documento : undefined }),
      });
      const dados = (await resp.json().catch(() => ({}))) as {
        invoiceUrl?: string;
        liberado?: boolean;
        erro?: string;
        campo?: string;
      };
      if (dados.liberado) {
        aba?.close();
        await recarregarRestaurante();
        return;
      }
      if (!resp.ok || !dados.invoiceUrl) {
        aba?.close();
        if (dados.campo === "documento") setMostrarDocumento(true);
        setErro(dados.erro ?? "Não foi possível abrir o pagamento. Tente de novo.");
        return;
      }
      setValidadeAntes(restaurante?.acesso_ate ?? null);
      setInvoiceUrl(dados.invoiceUrl);
      if (aba) aba.location.href = dados.invoiceUrl;
      else window.location.href = dados.invoiceUrl; // pop-up bloqueado: mesma aba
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

  if (valor === null) {
    return (
      <p className="rounded-lg bg-surface px-4 py-3 text-sm text-muted ring-1 ring-line">
        As vendas abrem em breve. Se você já pagou, fale com o suporte.
      </p>
    );
  }

  if (confirmado) {
    return (
      <div className="flex items-start gap-3 rounded-xl bg-profit-soft p-4 ring-1 ring-profit/30">
        <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-profit" />
        <p className="text-sm text-ink">
          <strong>Pagamento confirmado.</strong> Sua assinatura vale até{" "}
          <strong>{dataBR(validadeAgora)}</strong>.
        </p>
      </div>
    );
  }

  if (invoiceUrl) {
    return (
      <div className="rounded-xl bg-surface p-4 ring-1 ring-line">
        <p className="text-sm font-semibold text-ink">Aguardando a confirmação do pagamento</p>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          Assim que o pagamento for confirmado, esta tela avisa sozinha. Pix e cartão
          confirmam em instantes; boleto, em até 3 dias úteis.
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
    );
  }

  return (
    <form onSubmit={pagar}>
      {mostrarDocumento && (
        <label className="mb-4 block">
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
      )}

      {erro && <p className="mb-3 text-sm font-medium text-loss">{erro}</p>}

      <button
        type="submit"
        disabled={enviando}
        className="w-full rounded-xl bg-brand px-5 py-3.5 text-base font-bold text-white transition-colors hover:bg-brand-vivid disabled:opacity-60"
      >
        {enviando
          ? "Abrindo o pagamento…"
          : tipo === "primeira"
            ? `Assinar por ${brl(valor)}`
            : `Renovar por ${brl(valor)}`}
      </button>
      <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-xs text-muted">
        <ShieldCheck size={13} className="shrink-0" /> Pix, boleto ou cartão, pelo Asaas. Nenhum
        dado de cartão passa por aqui.
      </p>
    </form>
  );
}
