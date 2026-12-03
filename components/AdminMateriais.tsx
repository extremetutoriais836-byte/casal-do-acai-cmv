"use client";

import { useEffect, useState } from "react";
import { Upload } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { BUCKET_MATERIAIS, MATERIAIS } from "@/lib/materiais";
import { Card } from "@/components/ui";

const LIMITE = 50 * 1024 * 1024; // o bucket recusa acima disso

/**
 * Publicar os PDFs dos bônus. O arquivo vai do navegador direto para o
 * Storage, com um link de upload que o servidor assina só para admin.
 * Subir de novo no mesmo material substitui o PDF.
 */
export function AdminMateriais() {
  const [disp, setDisp] = useState<Map<string, number>>(new Map());
  const [enviando, setEnviando] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ slug: string; texto: string; ok: boolean } | null>(null);

  async function carregar() {
    const r = await fetch("/api/materiais");
    const d = (await r.json().catch(() => ({}))) as {
      materiais?: { slug: string; disponivel: boolean; tamanho: number }[];
    };
    setDisp(new Map((d.materiais ?? []).filter((m) => m.disponivel).map((m) => [m.slug, m.tamanho])));
  }

  useEffect(() => {
    void (async () => {
      await carregar();
    })();
  }, []);

  async function enviar(slug: string, arquivo: File | undefined) {
    if (!arquivo) return;
    setMsg(null);
    if (arquivo.type !== "application/pdf") {
      setMsg({ slug, texto: "Envie um arquivo PDF.", ok: false });
      return;
    }
    if (arquivo.size > LIMITE) {
      setMsg({ slug, texto: "O PDF passa de 50 MB. Comprima e tente de novo.", ok: false });
      return;
    }
    setEnviando(slug);
    try {
      const r = await fetch("/api/admin/materiais", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug }),
      });
      const d = (await r.json()) as { path?: string; token?: string; erro?: string };
      if (!r.ok || !d.path || !d.token) throw new Error(d.erro ?? "sem link de envio");
      const { error } = await supabase.storage
        .from(BUCKET_MATERIAIS)
        .uploadToSignedUrl(d.path, d.token, arquivo, { contentType: "application/pdf", upsert: true });
      if (error) throw error;
      setMsg({ slug, texto: "Publicado.", ok: true });
      await carregar();
    } catch (e) {
      setMsg({ slug, texto: `Falha ao enviar: ${(e as Error).message}`, ok: false });
    } finally {
      setEnviando(null);
    }
  }

  return (
    <Card className="mb-8">
      <h2 className="text-sm font-bold text-ink">Bônus (PDFs)</h2>
      <p className="mt-1 text-xs text-muted">
        O que aparece na aba &quot;Seus bônus&quot;. Até 50 MB por arquivo. Enviar de novo substitui.
      </p>
      <ul className="mt-4 divide-y divide-line">
        {MATERIAIS.map((m) => {
          const tam = disp.get(m.slug);
          return (
            <li key={m.slug} className="flex flex-wrap items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink">{m.titulo}</p>
                <p className="text-xs text-muted">
                  {tam !== undefined
                    ? `No ar · ${(tam / 1_048_576).toFixed(1).replace(".", ",")} MB`
                    : "Ainda não publicado — aparece como “em breve”"}
                </p>
                {msg?.slug === m.slug && (
                  <p className={`mt-1 text-xs font-medium ${msg.ok ? "text-profit" : "text-loss"}`}>
                    {msg.texto}
                  </p>
                )}
              </div>
              <label
                className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold ${
                  enviando === m.slug ? "bg-line text-muted" : "bg-brand text-white hover:bg-brand-vivid"
                }`}
              >
                <Upload size={14} />
                {enviando === m.slug ? "Enviando…" : tam !== undefined ? "Substituir" : "Enviar PDF"}
                <input
                  type="file"
                  accept="application/pdf"
                  className="hidden"
                  disabled={enviando !== null}
                  onChange={(e) => {
                    void enviar(m.slug, e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
