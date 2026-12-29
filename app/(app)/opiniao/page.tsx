"use client";

import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { Botao, Card, Chip, PageTitulo } from "@/components/ui";

/** "Dar minha opinião": três perguntas curtas, para ler e melhorar a ferramenta. */

const NOTAS = [
  { n: 1, texto: "Nada" },
  { n: 2, texto: "Pouco" },
  { n: 3, texto: "Mais ou menos" },
  { n: 4, texto: "Bastante" },
  { n: 5, texto: "Demais" },
];

export default function OpiniaoPage() {
  const { recarregarRestaurante } = useApp();
  const [nota, setNota] = useState<number | null>(null);
  const [mudou, setMudou] = useState<boolean | null>(null);
  const [comentario, setComentario] = useState("");
  const [chamar, setChamar] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [enviado, setEnviado] = useState(false);

  async function enviar() {
    if (nota === null) {
      setErro("Escolha quanto a calculadora te ajudou.");
      return;
    }
    setErro(null);
    setEnviando(true);
    const r = await fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nota, mudouPreco: mudou, comentario, podeChamar: chamar }),
    }).catch(() => null);
    const d = ((await r?.json().catch(() => ({}))) ?? {}) as { erro?: string };
    setEnviando(false);
    if (!r?.ok) {
      setErro(d.erro ?? "Sem conexão. Tente de novo.");
      return;
    }
    setEnviado(true);
    await recarregarRestaurante();
  }

  if (enviado) {
    return (
      <Card className="flex items-start gap-3">
        <CheckCircle2 size={22} className="mt-0.5 shrink-0 text-profit" />
        <p className="text-sm text-ink">
          <strong>Recebido, obrigado!</strong> É com respostas assim que a calculadora melhora.
        </p>
      </Card>
    );
  }

  return (
    <>
      <PageTitulo titulo="Sua opinião" subtitulo="São 3 perguntas. Leva 1 minuto." />
      <Card className="space-y-6">
        <fieldset>
          <legend className="text-sm font-semibold text-ink">
            Quanto a calculadora te ajudou a achar o preço certo?
          </legend>
          <div className="mt-3 flex flex-wrap gap-2">
            {NOTAS.map((o) => (
              <Chip key={o.n} ativo={nota === o.n} aria-pressed={nota === o.n} onClick={() => setNota(o.n)}>
                {o.texto}
              </Chip>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="text-sm font-semibold text-ink">Você mudou algum preço depois de usar?</legend>
          <div className="mt-3 flex gap-2">
            <Chip ativo={mudou === true} aria-pressed={mudou === true} onClick={() => setMudou(true)}>
              Sim
            </Chip>
            <Chip ativo={mudou === false} aria-pressed={mudou === false} onClick={() => setMudou(false)}>
              Ainda não
            </Chip>
          </div>
        </fieldset>
        <label className="block">
          <span className="text-sm font-semibold text-ink">O que faltou ou te atrapalhou?</span>
          <textarea
            value={comentario}
            onChange={(e) => setComentario(e.target.value)}
            maxLength={1000}
            rows={4}
            placeholder="Escreva do seu jeito."
            className="mt-2 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
          />
        </label>
        <label className="flex cursor-pointer items-center gap-3 text-sm text-ink">
          <input
            type="checkbox"
            checked={chamar}
            onChange={(e) => setChamar(e.target.checked)}
            className="h-4 w-4 accent-brand"
          />
          Podem me chamar no WhatsApp para falar disso
        </label>
        {erro && <p className="text-sm font-medium text-loss">{erro}</p>}
        <Botao onClick={() => void enviar()} disabled={enviando} className="w-full sm:w-auto">
          {enviando ? "Enviando…" : "Enviar opinião"}
        </Botao>
      </Card>
    </>
  );
}
