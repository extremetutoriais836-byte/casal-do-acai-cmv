"use client";

import { useRef, useState } from "react";
import { PlayCircle, X } from "lucide-react";
import { useApp, useVocab } from "@/components/AppContext";
import { AJUDAS, enderecoDoVideo, idDoVideo, type ChaveAjuda } from "@/lib/ajuda";

/**
 * O "?" ao lado do campo: texto curto e, se houver vídeo configurado no
 * /admin, "Ver em vídeo" ali mesmo. Fica FORA do <label>: dentro dele, tocar
 * no "?" levaria o cursor para o campo.
 */
export function Ajuda({ sobre, escuro = false, texto }: { sobre: ChaveAjuda; escuro?: boolean; texto?: string }) {
  const { config } = useApp();
  const dialogo = useRef<HTMLDialogElement>(null);
  const [tocando, setTocando] = useState(false);
  const { t } = useVocab();
  const a = { ...AJUDAS[sobre], titulo: t(AJUDAS[sobre].titulo), texto: t(AJUDAS[sobre].texto) };
  const video = idDoVideo(config.tutorialVideos[a.video]);

  return (
    <>
      <button
        type="button"
        aria-label={`Ajuda: ${a.titulo}`}
        onClick={() => dialogo.current?.showModal()}
        className={
          texto
            ? `text-xs font-semibold underline ${escuro ? "text-accent" : "text-brand"}`
            : "relative ml-1.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-line text-[11px] font-bold text-muted after:absolute after:-inset-2 hover:bg-brand hover:text-white"
        }
      >
        {texto ?? "?"}
      </button>
      <dialog
        ref={dialogo}
        aria-label={a.titulo}
        onClose={() => setTocando(false)}
        onClick={(e) => {
          if (e.target === dialogo.current) dialogo.current?.close();
        }}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-card p-0 text-left font-normal normal-case tracking-normal text-ink shadow-xl backdrop:bg-black/50"
      >
        <div className="p-5">
          <div className="flex items-start justify-between gap-3">
            <p className="text-lg font-extrabold leading-snug text-brand-deep">{a.titulo}</p>
            <button
              type="button"
              aria-label="Fechar"
              onClick={() => dialogo.current?.close()}
              className="-mr-1 -mt-1 shrink-0 rounded-lg p-2 text-muted hover:bg-line/60"
            >
              <X size={18} />
            </button>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-ink">{a.texto}</p>
          {video &&
            (tocando ? (
              <iframe
                src={enderecoDoVideo(video)}
                title={a.titulo}
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
                className="mt-4 aspect-video w-full rounded-xl border-0 bg-black"
              />
            ) : (
              <button
                type="button"
                onClick={() => setTocando(true)}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-vivid"
              >
                <PlayCircle size={16} /> Ver em vídeo
              </button>
            ))}
        </div>
      </dialog>
    </>
  );
}
