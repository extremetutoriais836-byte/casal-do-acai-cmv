"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/components/AppContext";
import { Botao, Input } from "@/components/ui";
import { mascaraTelefone, telefoneParaExibir, telefoneValido } from "@/lib/format";
import { amanha, depoisDeMostrar, numeroWhatsApp, textoFaltam } from "@/lib/lembrete";
import { supabase } from "@/lib/supabase";

/** "Faltam 8 dos seus 10 itens", ao abrir o app (regras em lib/lembrete.ts). */
export function LembreteCardapio() {
  const { restaurante, contadores, fechadas, fecharLembrete } = useApp();
  const router = useRouter();
  const [passo, setPasso] = useState<"aviso" | "telefone" | "pedido">("aviso");
  const [telefone, setTelefone] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const caixa = useRef<HTMLDivElement>(null);
  const gravacao = useRef<Promise<unknown> | null>(null);

  const id = restaurante?.id;
  const criadaEm = restaurante?.created_at;

  /** Uma gravação de cada vez, na ordem dos toques. Falhar não atrapalha ninguém. */
  function adiar(ate: string) {
    gravacao.current = Promise.resolve(gravacao.current).then(async () => {
      const { error } = await supabase.from("restaurantes").update({ lembrete_adiado_ate: ate }).eq("id", id);
      if (error) console.error("[lembrete] não gravou:", error);
    });
    return gravacao.current;
  }

  // Mostrar já conta: quem fecha a aba sem responder não vê de novo hoje.
  useEffect(() => {
    if (!id || !criadaEm || gravacao.current) return;
    void adiar(depoisDeMostrar(criadaEm, new Date()));
    caixa.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só ao aparecer
  }, []);

  if (!restaurante || !contadores.cardapio) return null;
  const { montados, total, proximo } = contadores.cardapio;
  const seguir = fechadas
    ? { texto: "Continuar pelos ingredientes", href: "/insumos" }
    : (proximo ?? { texto: "Continuar", href: "/fichas" });

  async function pedirAjuda(comTelefone?: string) {
    setErro(null);
    setEnviando(true);
    try {
      const res = await fetch("/api/ajuda", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(comTelefone ? { telefone: comTelefone } : {}),
      });
      if (res.ok) setPasso("pedido");
      else setErro(((await res.json().catch(() => ({}))) as { erro?: string }).erro ?? "Não deu para enviar. Tente de novo.");
    } catch {
      setErro("Sem internet agora. Tente de novo.");
    }
    setEnviando(false);
  }

  function travei() {
    if (numeroWhatsApp(restaurante!.telefone)) void pedirAjuda();
    else setPasso("telefone");
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
      <div
        ref={caixa}
        role="dialog"
        aria-modal="true"
        aria-labelledby="lembrete-titulo"
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === "Escape") fecharLembrete();
        }}
        className="w-full max-w-sm rounded-2xl bg-card p-6 shadow-xl outline-none"
      >
        {passo === "pedido" ? (
          <>
            <h2 id="lembrete-titulo" className="text-xl font-extrabold text-brand-deep">
              Pedido enviado
            </h2>
            <p className="mt-2 text-sm text-ink">
              A equipe da Locus vai te chamar no WhatsApp{" "}
              <strong>{telefone || telefoneParaExibir(restaurante.telefone)}</strong>.
            </p>
            <Botao className="mt-5 w-full py-3" onClick={fecharLembrete}>
              Entendi
            </Botao>
          </>
        ) : passo === "telefone" ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!telefoneValido(telefone)) return setErro("Confira o número: DDD e celular.");
              void pedirAjuda(telefone);
            }}
          >
            <h2 id="lembrete-titulo" className="text-xl font-extrabold text-brand-deep">
              Qual é o seu WhatsApp?
            </h2>
            <p className="mt-2 text-sm text-ink">A equipe da Locus te chama por ele.</p>
            <Input
              className="mt-3 w-full text-base"
              inputMode="tel"
              autoComplete="tel-national"
              autoFocus
              aria-label="WhatsApp com DDD"
              placeholder="(11) 98765-4321"
              value={telefone}
              onChange={(e) => {
                setTelefone(mascaraTelefone(e.target.value));
                setErro(null);
              }}
            />
            {erro && <p className="mt-2 text-sm font-medium text-loss">{erro}</p>}
            <Botao type="submit" className="mt-4 w-full py-3" disabled={enviando}>
              {enviando ? "Enviando…" : "Pedir ajuda"}
            </Botao>
            <button type="button" onClick={() => setPasso("aviso")} className="mt-3 w-full text-sm text-muted underline">
              Voltar
            </button>
          </form>
        ) : (
          <>
            <h2 id="lembrete-titulo" className="text-xl font-extrabold text-brand-deep">
              {textoFaltam({ montados, total })}
            </h2>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-line">
              <div className="h-full rounded-full bg-profit" style={{ width: `${(montados / total) * 100}%` }} />
            </div>
            <p className="mt-3 text-sm text-ink">
              {montados > 0
                ? "Você já começou. Item por item, o preço de cada um sai na hora."
                : "Monte o primeiro e veja o preço dele na hora."}
            </p>
            <Botao
              className="mt-5 w-full py-3"
              onClick={() => {
                fecharLembrete();
                router.push(seguir.href);
              }}
            >
              {seguir.texto}
            </Botao>
            <Botao variante="secundario" className="mt-2 w-full py-3" disabled={enviando} onClick={travei}>
              {enviando ? "Enviando…" : "Travei, quero ajuda da Locus"}
            </Botao>
            {erro && <p className="mt-2 text-sm font-medium text-loss">{erro}</p>}
            <button
              type="button"
              onClick={() => {
                void adiar(amanha(new Date()));
                fecharLembrete();
              }}
              className="mt-3 w-full py-1 text-sm font-medium text-muted underline"
            >
              Me lembre amanhã
            </button>
          </>
        )}
      </div>
    </div>
  );
}
