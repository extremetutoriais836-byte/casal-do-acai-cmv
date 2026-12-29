"use client";

import { useState } from "react";
import { Gift, MessageCircle, X } from "lucide-react";
import { Botao, Chip, Input } from "@/components/ui";
import { dataBR } from "@/lib/format";
import { diasGratis } from "@/lib/oferta";

/** Janela do painel: dar dias grátis a um cliente e, se quiser, pedir a opinião dele. */

export interface ContaDias {
  id: string;
  nome: string;
  telefone: string | null;
  acesso_ate: string | null;
  assinatura_status: string | null;
  assinatura_valida: boolean;
  /** Dias que esta conta já ganhou pelo painel. */
  dias_dados?: { dias: number; em: string }[];
}

const OPCOES = [7, 15, 30];

export function AdminDias({ conta, onFechar }: { conta: ContaDias; onFechar: (mudou: boolean) => void }) {
  const [dias, setDias] = useState("30");
  const [pedir, setPedir] = useState(true);
  const [motivo, setMotivo] = useState("");
  // Uma chave por concessão: repetir o envio não soma os dias de novo.
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [feito, setFeito] = useState<{ acessoAte: string; novaCobranca: string | null } | null>(null);

  const n = Number(dias);
  const valido = Number.isInteger(n) && n >= 1 && n <= 90;
  const comCartao = conta.assinatura_status === "teste" || conta.assinatura_status === "ativa";

  async function dar() {
    setErro(null);
    setEnviando(true);
    const r = await fetch("/api/admin/dias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restauranteId: conta.id, dias: n, pedirOpiniao: pedir, motivo, chave }),
    }).catch(() => null);
    const d = ((await r?.json().catch(() => ({}))) ?? {}) as {
      erro?: string;
      acessoAte?: string;
      novaCobranca?: string | null;
      pendente?: { chave: string; dias: number };
    };
    setEnviando(false);
    if (d.pendente) {
      // Uma concessão anterior parou no meio: o próximo clique conclui aquela.
      setChave(d.pendente.chave);
      setDias(String(d.pendente.dias));
    }
    if (!r?.ok || !d.acessoAte) {
      setErro(d.erro ?? "Sem resposta do servidor. Espere 5 minutos e clique de novo: os dias não são dados em dobro.");
      return;
    }
    setFeito({ acessoAte: d.acessoAte, novaCobranca: d.novaCobranca ?? null });
  }

  const mensagem = feito
    ? `Oi, ${conta.nome.split(" ")[0]}! Liberei mais ${diasGratis(n)} da Calculadora de CMV para você. Seu acesso vai até ${dataBR(feito.acessoAte)}.` +
      (pedir
        ? ` Em troca, me conta o que achou? Leva 1 minuto: ${window.location.origin}/opiniao`
        : ` É só entrar: ${window.location.origin}/login`)
    : "";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Dar dias grátis">
      <div className="w-full max-w-md rounded-2xl bg-card p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <h2 className="flex items-center gap-2 text-base font-bold text-ink">
            <Gift size={18} className="text-brand" /> {feito ? "Dias liberados" : "Dar dias grátis"}
          </h2>
          <button onClick={() => onFechar(feito !== null)} aria-label="Fechar" className="rounded p-1 text-muted hover:bg-line/60">
            <X size={18} />
          </button>
        </div>
        <p className="mt-1 text-sm text-muted">{conta.nome}</p>

        {feito ? (
          <>
            <p className="mt-4 text-sm text-ink">
              Acesso até <strong>{dataBR(feito.acessoAte)}</strong>.
              {feito.novaCobranca && (
                <>
                  {" "}
                  A próxima cobrança no cartão passou para{" "}
                  <strong>{feito.novaCobranca.split("-").reverse().join("/")}</strong>.
                </>
              )}
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              {conta.telefone && (
                <a
                  href={`https://wa.me/${conta.telefone}?text=${encodeURIComponent(mensagem)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-vivid"
                >
                  <MessageCircle size={15} /> Avisar no WhatsApp
                </a>
              )}
              <Botao variante="secundario" onClick={() => onFechar(true)}>
                Fechar
              </Botao>
            </div>
          </>
        ) : (
          <>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {OPCOES.map((o) => (
                <Chip key={o} ativo={dias === String(o)} onClick={() => setDias(String(o))}>
                  +{o} dias
                </Chip>
              ))}
              <Input
                inputMode="numeric"
                aria-label="Outra quantidade de dias"
                className="w-20 text-center"
                value={dias}
                onChange={(e) => setDias(e.target.value.replace(/\D/g, "").slice(0, 2))}
              />
            </div>
            <p className="mt-3 text-xs leading-relaxed text-muted">
              {conta.assinatura_valida && conta.acesso_ate
                ? `Soma ao acesso de hoje, que vai até ${dataBR(conta.acesso_ate)}.`
                : "O acesso acabou: os dias contam a partir de agora."}
              {comCartao && " A próxima cobrança no cartão é adiada junto, pelo mesmo número de dias."}
            </p>
            {(conta.dias_dados?.length ?? 0) > 0 && (
              <p className="mt-2 rounded-lg bg-warn-soft px-3 py-2 text-xs text-warn">
                Já ganhou: {conta.dias_dados!.map((d) => `${d.dias} dias em ${dataBR(d.em)}`).join(", ")}.
              </p>
            )}
            <label className="mt-3 block text-xs text-muted">
              Motivo (só você vê)
              <Input
                className="mt-1"
                maxLength={120}
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                placeholder="Ex: cliente da gestão"
              />
            </label>
            <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl bg-surface p-3 text-sm text-ink ring-1 ring-line">
              <input
                type="checkbox"
                checked={pedir}
                onChange={(e) => setPedir(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-brand"
              />
              <span>
                Pedir a opinião dele
                <span className="block text-xs text-muted">Aparece um aviso no topo do app até ele responder.</span>
              </span>
            </label>
            {erro && <p className="mt-3 text-sm font-medium text-loss">{erro}</p>}
            <Botao className="mt-5 w-full" disabled={!valido || enviando} onClick={() => void dar()}>
              {enviando ? "Liberando…" : valido ? `Dar ${diasGratis(n)}` : "Escolha de 1 a 90 dias"}
            </Botao>
          </>
        )}
      </div>
    </div>
  );
}
