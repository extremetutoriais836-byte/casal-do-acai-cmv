"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import {
  ensureRestauranteDoUsuario,
  getRestaurante,
  type Restaurante,
} from "@/lib/restaurante";
import { canaisDaLoja, canalPrincipal, type Canal } from "@/lib/canais";
import { getConfigApp, CONFIG_PADRAO, type ConfigApp } from "@/lib/config";
import { carregarCardapio } from "@/lib/cardapio";
import { diasSemConferir, etapasFechadas, precoPorConferir } from "@/lib/conferencia";
import { traduzErroBanco } from "@/lib/erros";
import { amanha, deveLembrar, DIAS_LEMBRETE } from "@/lib/lembrete";
import { diasDesdeVisita } from "@/lib/visita";
import { carregarPlanejados } from "@/lib/planejados";
import { calcularProgresso, linkDoPasso } from "@/lib/progresso";
import { revisar } from "@/lib/revisao";
import type { FaixaInsumo } from "@/lib/sanidade";
import { carregarTemplates, precosDeExemplo } from "@/lib/templates";
import type { ParteTour } from "@/lib/tour";
import type { Nicho } from "@/lib/categorias";
import { falar, vocabulario, type Vocabulario } from "@/lib/vocabulario";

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
  /** "4 de 10 itens montados". null = a conta não disse quantos itens tem. */
  cardapio: { montados: number; total: number; proximo: { texto: string; href: string } | null } | null;
  /** Preços do cardápio padrão que ninguém trocou nem confirmou. */
  precosDeExemplo: number;
  /** Quantos cartões há em "Revisar meu cadastro". */
  paraRevisar: number;
  /** Dias sem mexer em nenhum preço de compra; null = nada cadastrado. */
  diasSemConferir: number | null;
}

interface AppState {
  user: User | null;
  restaurante: Restaurante | null;
  config: ConfigApp;
  /** Onde a loja vende: sempre os quatro lugares, na ordem da tela. */
  canais: Canal[];
  /** O primeiro ligado: preço em destaque, meta do mês e simulador. */
  principal: Canal | null;
  contadores: Contadores;
  carregando: boolean;
  tutorialAberto: boolean;
  /** Etapas 2, 3 e 4 fechadas até terminar os ingredientes (só conta nova). */
  fechadas: boolean;
  parteTour: ParteTour;
  /** "Já cadastrei tudo o que uso": abre as etapas e continua o tour. */
  concluirIngredientes: () => Promise<string | null>;
  setRestaurante: (r: Restaurante) => void;
  recarregarRestaurante: () => Promise<void>;
  recarregarContadores: () => Promise<void>;
  /** Grava quantos itens tem no cardápio. Devolve a mensagem de erro, ou null. */
  definirItensCardapio: (n: number) => Promise<string | null>;
  /** "O que você vende?" Devolve a mensagem de erro, ou null. */
  definirNicho: (n: Nicho) => Promise<string | null>;
  /** "Agora não" da faixa: não pergunta de novo. */
  adiarItensCardapio: () => Promise<string | null>;
  /** "Faltam 8 dos seus 10 itens": decidido uma vez, ao abrir o app. */
  lembrete: boolean;
  fecharLembrete: () => void;
  abrirTutorial: () => void;
  fecharTutorial: () => void;
}

const Ctx = createContext<AppState | null>(null);

export function useApp(): AppState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useApp deve ser usado dentro de <AppProvider>");
  return ctx;
}

/** As palavras do tipo de loja: `t("cada {copo}")` vira "cada lanche" na hamburgueria. */
export function useVocab(): { v: Vocabulario; t: (texto: string) => string } {
  const nicho = useApp().restaurante?.nicho;
  return useMemo(() => {
    const v = vocabulario(nicho);
    return { v, t: (texto: string) => falar(v, texto) };
  }, [nicho]);
}

async function carregarContadores(
  restauranteId: string,
  declarado: number | null,
  faixas: FaixaInsumo[],
  nicho: Nicho
): Promise<Contadores> {
  const custosFixos = supabase
    .from("custos_fixos")
    .select("id", { count: "exact", head: true })
    .eq("restaurante_id", restauranteId)
    .then((r) => r.count ?? 0);
  try {
    // Uma leitura só do cardápio: menu, faixas e revisão contam a mesma coisa.
    const [custos, dados, templates, planejados] = await Promise.all([
      custosFixos,
      carregarCardapio(supabase, restauranteId),
      carregarTemplates(supabase),
      declarado === null ? [] : carregarPlanejados(supabase, restauranteId),
    ]);
    const { insumos, fichas, insumoPorId } = dados;
    const exemplos = precosDeExemplo(templates);
    let cardapio: Contadores["cardapio"] = null;
    if (declarado !== null) {
      const p = calcularProgresso({ declarado, fichas, insumoPorId, planejados, exemplos, vocab: vocabulario(nicho) });
      cardapio = { montados: p.montados, total: p.total, proximo: linkDoPasso(p) };
    }
    return {
      insumos: insumos.length,
      fichas: fichas.length,
      fichasMontadas: fichas.filter((f) => f.itens.some((i) => i.tipo === "base") || (f.produtos?.length ?? 0) > 0).length,
      custos,
      cardapio,
      precosDeExemplo: insumos.filter((i) => precoPorConferir(i, exemplos)).length,
      paraRevisar: revisar({ insumos, fichas, faixas, exemplos, nicho }).total,
      diasSemConferir: diasSemConferir(insumos, new Date()),
    };
  } catch (e) {
    // São só os números do menu: falhar aqui não pode travar o app.
    console.error("[contadores] não carregou:", e);
    return { insumos: 0, fichas: 0, fichasMontadas: 0, custos: await custosFixos, cardapio: null, precosDeExemplo: 0, paraRevisar: 0, diasSemConferir: null };
  }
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
    cardapio: null,
    precosDeExemplo: 0,
    paraRevisar: 0,
    diasSemConferir: null,
  });
  const [carregando, setCarregando] = useState(true);
  const [tutorialAberto, setTutorialAberto] = useState(false);
  // Segunda parte do tour, logo depois de terminar os ingredientes.
  const [lembrete, setLembrete] = useState(false);
  const [continuandoTour, setContinuandoTour] = useState(false);

  const recarregarContadores = useCallback(async () => {
    if (!restaurante) return;
    setContadores(await carregarContadores(restaurante.id, restaurante.itens_cardapio, config.faixasInsumo, restaurante.nicho));
  }, [restaurante, config.faixasInsumo]);

  const gravarRestaurante = useCallback(
    async (campos: Partial<Pick<Restaurante, "itens_cardapio" | "itens_cardapio_adiado_em" | "insumos_concluidos_em" | "lembrete_adiado_ate" | "nicho">>) => {
      if (!restaurante) return "Sua conta ainda está carregando. Tente de novo.";
      const { error } = await supabase.from("restaurantes").update(campos).eq("id", restaurante.id);
      if (error) {
        console.error("[restaurante] não gravou:", error);
        return traduzErroBanco(error, "salvar");
      }
      const novo = { ...restaurante, ...campos };
      setContadores(await carregarContadores(novo.id, novo.itens_cardapio, config.faixasInsumo, novo.nicho));
      setRestaurante((atual) => (atual ? { ...atual, ...campos } : atual));
      return null;
    },
    [restaurante, config.faixasInsumo]
  );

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
      const [r, cfg] = await Promise.all([
        ensureRestauranteDoUsuario(u),
        getConfigApp(supabase),
      ]);
      if (!ativo) return;
      setRestaurante(r);
      setConfig(cfg);
      // Última visita, para o painel admin. Sem await: falhar aqui nunca
      // pode atrasar nem travar o app.
      void supabase.rpc("registrar_visita").then(({ error }) => {
        if (error) console.warn("[visita] não registrou:", error.message);
      });
      const c = await carregarContadores(u.id, r.itens_cardapio, cfg.faixasInsumo, r.nicho);
      setContadores(c);
      if (!r.onboarding_ok) setTutorialAberto(true);
      else if (cfg.lembretesAtivos) setLembrete(deveLembrar(r, c.cardapio, new Date()));
      setCarregando(false);
    })();
    return () => {
      ativo = false;
    };
  }, [router]);

  const canais = useMemo(
    () => (restaurante ? canaisDaLoja(restaurante, config.taxasPlataformas) : []),
    [restaurante, config.taxasPlataformas]
  );
  const principal = useMemo(() => (canais.length > 0 ? canalPrincipal(canais) : null), [canais]);

  const fechadas = restaurante !== null && etapasFechadas(restaurante, config.etapasEmOrdemDesde);

  const value: AppState = {
    user,
    restaurante,
    config,
    canais,
    principal,
    contadores,
    carregando,
    tutorialAberto,
    fechadas,
    parteTour: fechadas ? "inicio" : continuandoTour ? "depois" : "completo",
    concluirIngredientes: async () => {
      const falha = await gravarRestaurante({ insumos_concluidos_em: new Date().toISOString() });
      if (!falha) {
        setContinuandoTour(true);
        setTutorialAberto(true);
      }
      return falha;
    },
    setRestaurante,
    recarregarRestaurante,
    recarregarContadores,
    definirItensCardapio: (n) => {
      // Conta antiga que acabou de dizer o número não leva o lembrete na mesma hora.
      const hoje = new Date();
      const antiga = (diasDesdeVisita(restaurante?.created_at ?? null, hoje) ?? 0) >= DIAS_LEMBRETE[0];
      const primeiraVez = restaurante?.itens_cardapio === null;
      return gravarRestaurante({ itens_cardapio: n, ...(primeiraVez && antiga ? { lembrete_adiado_ate: amanha(hoje) } : {}) });
    },
    definirNicho: (nicho) => gravarRestaurante({ nicho }),
    adiarItensCardapio: () => gravarRestaurante({ itens_cardapio_adiado_em: new Date().toISOString() }),
    lembrete,
    fecharLembrete: () => setLembrete(false),
    abrirTutorial: () => setTutorialAberto(true),
    fecharTutorial: () => {
      setTutorialAberto(false);
      setContinuandoTour(false);
    },
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
