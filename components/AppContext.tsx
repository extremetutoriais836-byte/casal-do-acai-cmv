"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import {
  ensureRestauranteDoUsuario,
  getRestaurante,
  type Restaurante,
} from "@/lib/restaurante";
import { getConfigApp, CONFIG_PADRAO, type ConfigApp } from "@/lib/config";

export interface Contadores {
  insumos: number;
  /** Total de copos — manda no card de primeira vez. */
  fichas: number;
  /**
   * Copos com ao menos um item que SEMPRE vai. Um copo criado e vazio não
   * conclui a etapa 2: não dá para calcular preço de copo sem nada dentro.
   */
  fichasMontadas: number;
  custos: number;
}

interface AppState {
  user: User | null;
  restaurante: Restaurante | null;
  config: ConfigApp;
  contadores: Contadores;
  carregando: boolean;
  tutorialAberto: boolean;
  setRestaurante: (r: Restaurante) => void;
  recarregarRestaurante: () => Promise<void>;
  recarregarContadores: () => Promise<void>;
  abrirTutorial: () => void;
  fecharTutorial: () => void;
}

const Ctx = createContext<AppState | null>(null);

export function useApp(): AppState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useApp deve ser usado dentro de <AppProvider>");
  return ctx;
}

async function carregarContadores(restauranteId: string): Promise<Contadores> {
  const conta = async (tabela: string) => {
    const { count } = await supabase
      .from(tabela)
      .select("id", { count: "exact", head: true })
      .eq("restaurante_id", restauranteId);
    return count ?? 0;
  };

  const [insumos, custos, idsFichas] = await Promise.all([
    conta("insumos"),
    conta("custos_fixos"),
    supabase.from("fichas_tecnicas").select("id").eq("restaurante_id", restauranteId),
  ]);

  const ids = ((idsFichas.data ?? []) as { id: string }[]).map((f) => f.id);
  let fichasMontadas = 0;
  if (ids.length > 0) {
    const { data } = await supabase
      .from("ingredientes_ficha")
      .select("ficha_tecnica_id")
      .eq("tipo", "base")
      .in("ficha_tecnica_id", ids);
    fichasMontadas = new Set(
      ((data ?? []) as { ficha_tecnica_id: string }[]).map((i) => i.ficha_tecnica_id)
    ).size;
  }

  return { insumos, fichas: ids.length, fichasMontadas, custos };
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [restaurante, setRestaurante] = useState<Restaurante | null>(null);
  const [config, setConfig] = useState<ConfigApp>(CONFIG_PADRAO);
  const [contadores, setContadores] = useState<Contadores>({
    insumos: 0,
    fichas: 0,
    fichasMontadas: 0,
    custos: 0,
  });
  const [carregando, setCarregando] = useState(true);
  const [tutorialAberto, setTutorialAberto] = useState(false);

  const recarregarContadores = useCallback(async () => {
    if (!restaurante) return;
    setContadores(await carregarContadores(restaurante.id));
  }, [restaurante]);

  const recarregarRestaurante = useCallback(async () => {
    if (!user) return;
    setRestaurante(await getRestaurante(user.id));
  }, [user]);

  useEffect(() => {
    let ativo = true;
    (async () => {
      const { data } = await supabase.auth.getUser();
      const u = data.user ?? null;
      if (!ativo) return;
      if (!u) {
        router.replace("/login");
        return;
      }
      setUser(u);
      const [r, lida] = await Promise.all([
        ensureRestauranteDoUsuario(u),
        getConfigApp(supabase),
      ]);
      if (!ativo) return;
      const cfg = { ...lida };
      // Veio por um link /convite e ainda não começou o teste: os dias são os
      // do link, se ele ainda valer. O servidor confere de novo no checkout.
      if (cfg.cobrancaAtiva && r.acesso === "pendente" && r.link_teste && !r.teste_ate) {
        try {
          const o = await (await fetch(`/api/oferta?convite=${encodeURIComponent(r.link_teste)}`)).json();
          if (Number.isInteger(o?.dias)) cfg.diasTeste = o.dias;
        } catch {
          // Sem resposta, valem os dias padrão; o checkout corrige se for o caso.
        }
      }
      if (!ativo) return;
      setRestaurante(r);
      setConfig(cfg);
      // Última visita, para o painel admin. Sem await: falhar aqui nunca
      // pode atrasar nem travar o app.
      void supabase.rpc("registrar_visita").then(({ error }) => {
        if (error) console.warn("[visita] não registrou:", error.message);
      });
      setContadores(await carregarContadores(u.id));
      if (!r.onboarding_ok) setTutorialAberto(true);
      setCarregando(false);
    })();
    return () => {
      ativo = false;
    };
  }, [router]);

  const value: AppState = {
    user,
    restaurante,
    config,
    contadores,
    carregando,
    tutorialAberto,
    setRestaurante,
    recarregarRestaurante,
    recarregarContadores,
    abrirTutorial: () => setTutorialAberto(true),
    fecharTutorial: () => setTutorialAberto(false),
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
