"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { CalendarCheck2, Check, ClipboardCheck, ClipboardList, Gift, Lock, LogOut, PlayCircle, Scale, ShieldCheck } from "lucide-react";
import { dataBR } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import { Logo } from "./Logo";
import { ICONE_NICHO, NAV_ITENS, type NavItem } from "./nav";
import { ROTAS_DEPOIS_DOS_INGREDIENTES } from "@/lib/conferencia";
import { FalarComLocus } from "./FalarComLocus";
import { useApp, useVocab, type Contadores } from "./AppContext";
import type { Restaurante } from "@/lib/restaurante";

/**
 * Quando uma etapa conta como concluída.
 *   1. tem ingrediente cadastrado; conta nova só conclui quando confere
 *      todos e toca em "Já cadastrei tudo o que uso"
 *   2. tem copo COM ao menos um item que sempre vai (copo vazio não conta:
 *      não há preço a calcular). Quem disse quantos itens tem no cardápio
 *      só conclui com todos montados
 *   3. informou quantos copos vende por mês — é o que faz o gasto fixo
 *      entrar no preço. Quem pulou a etapa não ganha o visto, porque não
 *      concluiu; e o resultado diz que está sem os gastos fixos.
 *   4. sempre acessível, nunca marcada.
 */
function etapaConcluida(
  item: NavItem,
  c: Contadores,
  r: Restaurante | null,
  fechadas: boolean
): boolean {
  if (item.requer === "insumos") return !fechadas && c.insumos > 0;
  if (fechadas) return false;
  if (item.requer === "fichas") return c.cardapio ? c.cardapio.montados >= c.cardapio.total : c.fichasMontadas > 0;
  if (item.requer === "copos_mes") return (r?.copos_mes ?? 0) > 0;
  return false;
}

export function Sidebar({
  onNavigate,
  mostrarAdmin = false,
}: {
  onNavigate?: () => void;
  mostrarAdmin?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { contadores, abrirTutorial, restaurante, config, fechadas } = useApp();
  const { v, t } = useVocab();

  const feitas = NAV_ITENS.filter(
    (i) => i.requer && etapaConcluida(i, contadores, restaurante, fechadas)
  ).length;
  // Só as etapas que o lojista preenche. "Seus preços" é o resultado:
  // contar junto fazia o progresso pular de 2 para 4.
  const totalComEtapa = NAV_ITENS.filter((i) => i.requer).length;

  async function sair() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  return (
    <aside className="flex h-full w-72 flex-col border-r border-line bg-card">
      <div className="shrink-0 px-5 pt-6 pb-4">
        <Logo />
        {restaurante?.nome_loja && (
          <p className="mt-2 truncate text-sm font-semibold text-brand-deep" title={restaurante.nome_loja}>
            {restaurante.nome_loja}
          </p>
        )}
      </div>

      {/* progresso */}
      <div className="shrink-0 px-5 pb-4">
        <div className="flex items-center justify-between text-xs font-medium text-muted">
          <span>Seu progresso</span>
          <span>
            {feitas} de {totalComEtapa} etapas
          </span>
        </div>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-line">
          <div
            className="h-full rounded-full bg-brand transition-all"
            style={{ width: `${(feitas / totalComEtapa) * 100}%` }}
          />
        </div>
      </div>

      <nav data-tour="menu-etapas" className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3">
        {NAV_ITENS.map((item, idx) => {
          const ativo = pathname === item.href;
          const concluida = item.requer ? etapaConcluida(item, contadores, restaurante, fechadas) : false;
          const trancada = fechadas && ROTAS_DEPOIS_DOS_INGREDIENTES.includes(item.href);
          const Icone = item.requer === "fichas" ? ICONE_NICHO[v.nicho] : item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors ${
                ativo ? "bg-brand/10 text-brand-deep" : "text-ink hover:bg-line/50"
              }`}
            >
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-bold ${
                  ativo ? "bg-brand text-white" : "bg-line/70 text-muted group-hover:bg-line"
                }`}
              >
                {trancada ? <Lock size={14} aria-label="Fechada" /> : concluida ? <Check size={16} /> : idx + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <Icone size={15} className={ativo ? "text-brand" : "text-muted"} />
                  <span className="truncate text-sm font-semibold">{t(item.label)}</span>
                </span>
                <span className="block truncate text-xs text-muted">
                  {trancada
                    ? "Termine os ingredientes primeiro"
                    : item.requer === "fichas" && contadores.cardapio
                    ? `${contadores.cardapio.montados} de ${contadores.cardapio.total} montados`
                    : item.descricao}
                </span>
              </span>
            </Link>
          );
        })}

        {/* Consulta — fora da numeração: não é etapa, é referência do dia a dia. */}
        <div data-tour="menu-consultar" className="!mt-4 border-t border-line pt-3">
          <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
            Consultar
          </p>
          <Link
            href="/dashboard#cardapio"
            onClick={onNavigate}
            className="group flex items-center gap-3 rounded-xl px-3 py-2.5 text-ink transition-colors hover:bg-line/50"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-line/70 text-muted group-hover:bg-line">
              {fechadas ? <Lock size={14} aria-label="Fechada" /> : <ClipboardList size={16} />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">Seu cardápio</span>
              <span className="block truncate text-xs text-muted">
                {fechadas ? "Termine os ingredientes primeiro" : "Preço e ficha técnica de cada item"}
              </span>
            </span>
          </Link>
          <Link
            href="/revisar"
            onClick={onNavigate}
            className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors ${
              pathname === "/revisar" ? "bg-brand/10 text-brand-deep" : "text-ink hover:bg-line/50"
            }`}
          >
            <span
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                pathname === "/revisar" ? "bg-brand text-white" : "bg-line/70 text-muted group-hover:bg-line"
              }`}
            >
              <ClipboardCheck size={16} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2 text-sm font-semibold">
                <span className="truncate">Revisar meu cadastro</span>
                {contadores.paraRevisar > 0 && (
                  <span className="shrink-0 rounded-full bg-warn-soft px-1.5 text-[11px] font-bold text-warn">
                    {contadores.paraRevisar}
                  </span>
                )}
              </span>
              <span className="block truncate text-xs text-muted">
                {contadores.paraRevisar > 0 ? "O que parece errado" : "Nada para corrigir"}
              </span>
            </span>
          </Link>
          <Link
            href="/nova-conta"
            onClick={onNavigate}
            className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors ${
              pathname === "/nova-conta" ? "bg-brand/10 text-brand-deep" : "text-ink hover:bg-line/50"
            }`}
          >
            <span
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                pathname === "/nova-conta" ? "bg-brand text-white" : "bg-line/70 text-muted group-hover:bg-line"
              }`}
            >
              {fechadas ? <Lock size={14} aria-label="Fechada" /> : <Scale size={16} />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">Nova conta do CMV</span>
              <span className="block truncate text-xs text-muted">
                {fechadas
                  ? "Termine os ingredientes primeiro"
                  : restaurante?.regra_cmv === 2
                    ? "Em uso na loja toda"
                    : "Compare antes de trocar"}
              </span>
            </span>
          </Link>
          <Link
            href="/bonus"
            onClick={onNavigate}
            className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors ${
              pathname === "/bonus" ? "bg-brand/10 text-brand-deep" : "text-ink hover:bg-line/50"
            }`}
          >
            <span
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                pathname === "/bonus" ? "bg-brand text-white" : "bg-line/70 text-muted group-hover:bg-line"
              }`}
            >
              <Gift size={16} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">Seus bônus</span>
              <span className="block truncate text-xs text-muted">Guia do iFood e e-books</span>
            </span>
          </Link>
          {config.cobrancaAtiva && (
            <Link
              href="/assinatura"
              onClick={onNavigate}
              className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors ${
                pathname === "/assinatura" ? "bg-brand/10 text-brand-deep" : "text-ink hover:bg-line/50"
              }`}
            >
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                  pathname === "/assinatura" ? "bg-brand text-white" : "bg-line/70 text-muted group-hover:bg-line"
                }`}
              >
                <CalendarCheck2 size={16} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">Minha assinatura</span>
                <span className="block truncate text-xs text-muted">
                  {restaurante?.acesso === "liberado"
                    ? "Cortesia, sem prazo"
                    : restaurante?.acesso_ate
                      ? `Válida até ${dataBR(restaurante.acesso_ate)}`
                      : "Assinar"}
                </span>
              </span>
            </Link>
          )}
        </div>

        {mostrarAdmin && (
          <Link
            href="/admin"
            onClick={onNavigate}
            className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors ${
              pathname === "/admin" ? "bg-brand/10 text-brand-deep" : "text-ink hover:bg-line/50"
            }`}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-line/70 text-muted group-hover:bg-line">
              <ShieldCheck size={16} />
            </span>
            <span className="text-sm font-semibold">Painel administrativo</span>
          </Link>
        )}
      </nav>

      {/* rodapé: tutorial + logout + crédito Locus */}
      <div className="mt-auto shrink-0 space-y-2 border-t border-line px-3 py-4">
        <button
          onClick={() => {
            abrirTutorial();
            onNavigate?.();
          }}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-brand hover:bg-brand/10"
        >
          <PlayCircle size={16} />
          Ver o tour guiado
        </button>
        <FalarComLocus onde="menu" />
        <button
          onClick={sair}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-muted hover:bg-line/50"
        >
          <LogOut size={16} />
          Sair
        </button>
        <a
          href="https://locuscompany.com.br"
          target="_blank"
          rel="noopener noreferrer"
          className="block px-3 pt-2 text-[11px] leading-tight text-muted hover:text-brand"
        >
          Ferramenta desenvolvida pela{" "}
          <span className="font-semibold">Locus Company</span>
        </a>
      </div>
    </aside>
  );
}
