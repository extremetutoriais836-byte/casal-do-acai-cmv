"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, PlayCircle, X } from "lucide-react";
import { idDoVideo } from "@/lib/ajuda";
import { useApp, useVocab } from "@/components/AppContext";
import { marcarOnboardingOk } from "@/lib/restaurante";
import { passosDoTour, posicionar, type Posicao } from "@/lib/tour";

/**
 * Tour guiado do primeiro acesso (e do "Ver o tour guiado" do menu).
 *
 * Em cada passo: vai para a tela certa, acha o alvo (`data-tour`), rola até
 * ele, escurece o resto e aponta com uma seta animada, com um balão curto ao
 * lado. Rápido de propósito: um título, uma frase, "Próximo".
 *
 * Enquanto o tour está aberto, a tela por baixo não recebe toques — assim
 * ninguém se perde no meio. Esc pula; setas do teclado andam.
 */

function visivel(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
}

interface Medida {
  passo: number;
  pos: Posicao;
  texto?: string;
}

export function TourGuiado() {
  const { tutorialAberto, parteTour, fecharTutorial, config, user, restaurante, setRestaurante } = useApp();
  const router = useRouter();
  const pathname = usePathname();
  const [passo, setPasso] = useState(0);
  const [medida, setMedida] = useState<Medida | null>(null);
  // Cada passo leva para a sua tela UMA vez. Se a tela mandar para outra
  // (ex.: conta sem nada cadastrado), o tour segue onde estiver em vez de
  // ficar empurrando de volta.
  const levado = useRef(-1);

  const { v } = useVocab();
  const passos = useMemo(() => passosDoTour(parteTour, v), [parteTour, v]);
  const atual = passos[Math.min(passo, passos.length - 1)];
  const ultimo = passo === passos.length - 1;
  const naTelaCerta = !atual.rota || atual.rota === pathname;

  const concluir = useCallback(
    async (irPara?: string) => {
      fecharTutorial();
      setPasso(0);
      setMedida(null);
      if (irPara) router.push(irPara);
      if (user) await marcarOnboardingOk(user.id);
      if (restaurante && !restaurante.onboarding_ok) setRestaurante({ ...restaurante, onboarding_ok: true });
    },
    [fecharTutorial, router, user, restaurante, setRestaurante]
  );

  const avancar = useCallback(() => {
    if (ultimo) void concluir(parteTour === "depois" ? "/fichas" : "/insumos");
    else setPasso((p) => p + 1);
  }, [ultimo, concluir, parteTour]);
  const voltar = useCallback(() => setPasso((p) => Math.max(0, p - 1)), []);

  // 1. Leva para a tela do passo (uma vez por passo).
  useEffect(() => {
    if (!tutorialAberto) {
      levado.current = -1;
      return;
    }
    if (!naTelaCerta && atual.rota && levado.current !== passo) {
      levado.current = passo;
      router.push(atual.rota);
    }
  }, [tutorialAberto, naTelaCerta, atual.rota, passo, router]);

  // 2. Acha o alvo, rola até ele e mede (e mede de novo se a tela rolar ou
  // mudar de tamanho). Enquanto a tela do passo não chega, espera.
  useEffect(() => {
    if (!tutorialAberto) return;
    let vivo = true;
    let alvo: HTMLElement | null = null;
    let texto: string | undefined;
    let tentativas = 0;
    const timers: ReturnType<typeof setTimeout>[] = [];

    const medir = () => {
      if (!vivo) return;
      const r = alvo?.getBoundingClientRect() ?? null;
      setMedida({
        passo,
        texto,
        pos: posicionar(
          r ? { top: r.top, left: r.left, width: r.width, height: r.height } : null,
          window.innerWidth,
          window.innerHeight
        ),
      });
    };

    const procurar = () => {
      if (!vivo) return;
      const { alvos, rota } = passos[Math.min(passo, passos.length - 1)];
      const chegou = !rota || window.location.pathname === rota;
      // O alvo preferido pode depender de dados que ainda estão chegando
      // (ex.: o cartão do cardápio padrão só aparece depois de carregar os
      // ingredientes). Nas primeiras tentativas, só ele vale.
      const aceitos = !chegou && tentativas < 16 ? [] : tentativas < 6 ? alvos.slice(0, 1) : alvos;
      for (const a of aceitos) {
        const el = Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${a.id}"]`)).find(visivel);
        if (el) {
          alvo = el;
          texto = a.texto;
          break;
        }
      }
      // A tela pode estar carregando: tenta por ~2 s antes do cartão central.
      if (!alvo && alvos.length > 0 && tentativas++ < 16) {
        timers.push(setTimeout(procurar, 120));
        return;
      }
      if (!alvo) return medir();

      const r = alvo.getBoundingClientRect();
      const vh = window.innerHeight;
      const alto = r.height > vh * 0.45;
      const foraDaTela = r.top < 64 || r.bottom > vh - 16;
      if (alto || foraDaTela) {
        const destino = alto ? window.scrollY + r.top - 84 : window.scrollY + r.top - (vh - r.height) / 2;
        window.scrollTo({ top: Math.max(0, destino), behavior: "smooth" });
        timers.push(setTimeout(medir, 450));
      } else {
        medir();
      }
    };

    timers.push(setTimeout(procurar, 120));
    window.addEventListener("resize", medir);
    window.addEventListener("scroll", medir, { passive: true });
    return () => {
      vivo = false;
      timers.forEach(clearTimeout);
      window.removeEventListener("resize", medir);
      window.removeEventListener("scroll", medir);
    };
  }, [tutorialAberto, passo, passos, pathname]);

  // 3. Teclado.
  useEffect(() => {
    if (!tutorialAberto) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") void concluir();
      else if (e.key === "ArrowRight") avancar();
      else if (e.key === "ArrowLeft") voltar();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tutorialAberto, concluir, avancar, voltar]);

  if (!tutorialAberto) return null;

  const pronta = medida !== null && medida.passo === passo;
  const pos = pronta ? medida.pos : null;
  const videoId = atual.video ? idDoVideo(config.tutorialVideos[atual.video]) : null;

  return (
    <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-labelledby="tour-titulo">
      {/* Fundo escuro com o "buraco" no alvo. */}
      {pos && pos.seta ? (
        <div
          aria-hidden
          className="pointer-events-none fixed rounded-2xl ring-2 ring-brand-light transition-all duration-300"
          style={{
            top: pos.destaque.top,
            left: pos.destaque.left,
            width: pos.destaque.width,
            height: pos.destaque.height,
            boxShadow: "0 0 0 9999px rgba(10, 12, 24, 0.62)",
          }}
        />
      ) : (
        <div aria-hidden className="fixed inset-0 bg-[rgba(10,12,24,0.62)] transition-opacity" />
      )}

      {/* A seta. */}
      {pos?.seta && (
        <div
          aria-hidden
          className={`fixed flex h-10 w-10 items-center justify-center text-brand-light drop-shadow-lg ${
            pos.seta.aponta === "cima" ? "tour-seta-cima" : "tour-seta-baixo"
          }`}
          style={{ left: pos.seta.x - 20, top: pos.seta.top }}
        >
          {pos.seta.aponta === "cima" ? <ArrowUp size={40} strokeWidth={3} /> : <ArrowDown size={40} strokeWidth={3} />}
        </div>
      )}

      {/* O balão. */}
      {pronta && (
        <div
          className="tour-balao fixed rounded-2xl bg-card p-5 shadow-2xl"
          style={{
            top: pos?.balao.top,
            bottom: pos?.balao.bottom,
            left: pos?.balao.left,
            width: pos?.balao.width,
          }}
        >
          <div className="flex items-start justify-between gap-3">
            <p className="text-[11px] font-bold uppercase tracking-wide text-brand">{atual.etiqueta}</p>
            <button
              onClick={() => void concluir()}
              className="-mr-2 -mt-1 flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium text-muted hover:bg-line/60"
            >
              Pular <X size={13} />
            </button>
          </div>
          <h2 id="tour-titulo" className="mt-1 text-lg font-extrabold leading-snug text-brand-deep">
            {atual.titulo}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-ink">{medida.texto ?? atual.texto}</p>
          {videoId && (
            <a
              href={`https://www.youtube.com/watch?v=${videoId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:text-brand-vivid"
            >
              <PlayCircle size={14} /> Ver em vídeo
            </a>
          )}

          <div className="mt-4 flex items-center justify-between gap-3">
            <div className="flex gap-1.5" aria-label={`Passo ${passo + 1} de ${passos.length}`}>
              {passos.map((_, i) => (
                <span
                  key={i}
                  className={`h-1.5 rounded-full transition-all ${i === passo ? "w-5 bg-brand" : "w-1.5 bg-line"}`}
                />
              ))}
            </div>
            <div className="flex items-center gap-1">
              {passo > 0 && (
                <button
                  onClick={voltar}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-muted hover:bg-line/60"
                >
                  Voltar
                </button>
              )}
              <button
                onClick={avancar}
                autoFocus
                className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-vivid"
              >
                {passo === 0 && !atual.rota ? "Mostrar onde fica" : ultimo ? "Começar agora" : "Próximo"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
