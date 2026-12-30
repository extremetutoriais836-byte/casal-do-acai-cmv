"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { AppProvider, useApp } from "@/components/AppContext";
import { Sidebar } from "@/components/Sidebar";
import { TourGuiado } from "@/components/TourGuiado";
import { Logo } from "@/components/Logo";
import { NavegacaoEtapas } from "@/components/NavegacaoEtapas";
import { LiberarAcesso } from "@/components/LiberarAcesso";
import { AvisoVencimento } from "@/components/AvisoVencimento";
import { LembreteCardapio } from "@/components/LembreteCardapio";
import { FaixaCardapio, PerguntaCardapio } from "@/components/PerguntaCardapio";
import { FalarComLocus } from "@/components/FalarComLocus";
import { EtapaFechada, FaixaExemplos, FaixaPrecosAntigos, FaixaRevisar } from "@/components/EtapaFechada";
import { NAV_ITENS } from "@/components/nav";
import { temAcesso } from "@/lib/acesso";
import { DIAS_PRECO_ANTIGO, ROTAS_DEPOIS_DOS_INGREDIENTES } from "@/lib/conferencia";
import { comoPerguntar } from "@/lib/progresso";

function Shell({ children }: { children: React.ReactNode }) {
  const { carregando, restaurante, config, contadores, fechadas, lembrete, tutorialAberto } = useApp();

  // Cobrança ligada e sem assinatura em dia: a tela de compra toma o lugar
  // do app. Desligada, todo mundo entra — é assim que o app se comporta até
  // o admin ligar a cobrança. /assinatura fica sempre aberta.
  const aguardandoPagamento =
    !carregando &&
    Boolean(restaurante) &&
    !temAcesso(restaurante!, { ativa: config.cobrancaAtiva }) &&
    !restaurante!.bloqueado;
  // Conta nova diz quantos itens tem antes de tudo; a antiga vê só uma faixa,
  // nas quatro etapas.
  const pathname = usePathname();
  const pergunta = !carregando && restaurante && !aguardandoPagamento && !restaurante.bloqueado
    ? comoPerguntar(restaurante, config.itensCardapioDesde)
    : null;
  const perguntarAntes = pergunta === "tela" && pathname !== "/assinatura";
  const etapaTrancada = fechadas && ROTAS_DEPOIS_DOS_INGREDIENTES.includes(pathname);
  // Uma faixa por vez, menos na tela do preço: lá o aviso de exemplo sempre aparece.
  const avisarExemplos =
    !fechadas &&
    contadores.precosDeExemplo > 0 &&
    (pathname === "/dashboard" || (pergunta !== "faixa" && ["/fichas", "/custos-fixos"].includes(pathname)));
  const avisarRevisao =
    contadores.paraRevisar > 0 &&
    (pathname === "/insumos" || (pathname === "/dashboard" && !fechadas)) &&
    !avisarExemplos &&
    pergunta !== "faixa";
  // Com preço de exemplo ou alerta aberto, o aviso certo é o outro.
  const avisarAntigos =
    !fechadas &&
    (contadores.diasSemConferir ?? 0) >= DIAS_PRECO_ANTIGO &&
    contadores.precosDeExemplo === 0 &&
    ["/insumos", "/dashboard"].includes(pathname) &&
    !avisarRevisao &&
    pergunta !== "faixa";
  const [drawer, setDrawer] = useState(false);
  const [admin, setAdmin] = useState(false);

  useEffect(() => {
    fetch("/api/admin?probe=1")
      .then((r) => (r.ok ? r.json() : { admin: false }))
      .then((d) => setAdmin(Boolean(d?.admin)))
      .catch(() => setAdmin(false));
  }, []);

  return (
    <div className="flex min-h-screen bg-surface">
      {/* Sidebar desktop */}
      <div className="hidden md:block">
        <div className="sticky top-0 h-screen">
          <Sidebar mostrarAdmin={admin} />
        </div>
      </div>

      {/* Drawer mobile */}
      {drawer && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDrawer(false)} />
          <div className="absolute left-0 top-0 h-full">
            <Sidebar mostrarAdmin={admin} onNavigate={() => setDrawer(false)} />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar mobile */}
        <header className="flex items-center justify-between border-b border-line bg-card px-4 py-3 md:hidden">
          <div className="flex min-w-0 items-center gap-2">
            <Logo size={30} />
            {restaurante?.nome_loja && (
              <span className="min-w-0 truncate border-l border-line pl-2 text-sm font-semibold text-brand-deep">
                {restaurante.nome_loja}
              </span>
            )}
          </div>
          <button
            onClick={() => setDrawer((d) => !d)}
            aria-label="Menu"
            data-tour="menu-mobile"
            className="rounded-lg p-2 text-ink hover:bg-line/60"
          >
            {drawer ? <X size={20} /> : <Menu size={20} />}
          </button>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 md:px-8 md:py-10">
          {carregando ? (
            <div className="flex h-64 items-center justify-center text-muted">
              Carregando…
            </div>
          ) : restaurante?.bloqueado ? (
            <div className="mx-auto mt-10 max-w-md rounded-2xl border border-line bg-card p-8 text-center">
              <h2 className="text-lg font-bold text-brand-deep">Acesso suspenso</h2>
              <p className="mt-2 text-sm text-muted">
                Seu acesso a esta ferramenta foi suspenso. Se acha que é engano, fale com quem
                te entregou o material.
              </p>
            </div>
          ) : aguardandoPagamento ? (
            <LiberarAcesso />
          ) : perguntarAntes && restaurante ? (
            <PerguntaCardapio restauranteId={restaurante.id} />
          ) : (
            <>
              <AvisoVencimento />
              {pergunta === "faixa" && NAV_ITENS.some((i) => i.href === pathname) && <FaixaCardapio />}
              {avisarExemplos && <FaixaExemplos quantos={contadores.precosDeExemplo} />}
              {avisarRevisao && <FaixaRevisar quantos={contadores.paraRevisar} />}
              {avisarAntigos && <FaixaPrecosAntigos dias={contadores.diasSemConferir!} />}
              {etapaTrancada ? <EtapaFechada /> : children}
              {!etapaTrancada && <NavegacaoEtapas />}
            </>
          )}
          {!carregando && <FalarComLocus onde="pagina" />}
        </main>
      </div>

      {/* O tutorial é de como usar o app: só depois que o acesso está liberado. */}
      {!aguardandoPagamento && !perguntarAntes && <TourGuiado />}
      {lembrete && !carregando && !tutorialAberto && !aguardandoPagamento && !perguntarAntes && !restaurante?.bloqueado &&
        pathname !== "/assinatura" && <LembreteCardapio />}
    </div>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppProvider>
      <Shell>{children}</Shell>
    </AppProvider>
  );
}
