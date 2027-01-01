"use client";

import { useState } from "react";
import { Check, Plus, X } from "lucide-react";
import { useVocab } from "@/components/AppContext";
import { ContadorItens } from "@/components/ContadorItens";
import { Botao, Card } from "@/components/ui";
import { brl } from "@/lib/format";
import { TEXTO_PENDENCIA, type ItemPlanejado, type Progresso } from "@/lib/progresso";

/** Acima disto, as vagas sem nome viram um cartão só ("+ 12 sem nome"). */
const MAX_VAGAS = 6;

/**
 * "4 de 10 itens montados": os prontos com o custo, os que faltam
 * tracejados, e um botão que já diz o próximo.
 */
export function QuadroCardapio({
  progresso,
  custos,
  selecionadaId,
  bloqueado,
  onAbrir,
  onMontar,
  onNovo,
  onDescartar,
  onNumero,
}: {
  progresso: Progresso;
  /** Custo do copo por ficha, calculado pelo motor. */
  custos: Map<string, number>;
  selecionadaId: string | null;
  /** Sem ingrediente cadastrado ainda: mostra o quadro, mas não monta. */
  bloqueado: boolean;
  onAbrir: (fichaId: string) => void;
  onMontar: (p: ItemPlanejado) => void;
  onNovo: () => void;
  onDescartar: (p: ItemPlanejado) => void;
  onNumero: (n: number) => Promise<string | null>;
}) {
  const { t } = useVocab();
  const { montados, total, fichas, planejados, semNome, proximo } = progresso;
  const conhecidos = fichas.length + planejados.length;
  const [numero, setNumero] = useState<number | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const vagas = semNome <= MAX_VAGAS ? semNome : 1;
  const faltaExemplo = fichas.some((f) => f.pendencia === "precos_de_exemplo");

  function seguir() {
    if (!proximo) return;
    if (proximo.tipo === "ficha") onAbrir(proximo.id);
    else if (proximo.tipo === "planejado") onMontar(planejados.find((p) => p.id === proximo.id)!);
    else onNovo();
  }

  return (
    <Card className="mb-5" tour="quadro-cardapio">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-extrabold text-brand-deep">
          {montados} de {total} {total === 1 ? "item montado" : "itens montados"}
        </h2>
        {numero === null && (
          <button type="button" onClick={() => setNumero(total)} className="text-xs font-semibold text-brand underline">
            Mudar o número
          </button>
        )}
      </div>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-line">
        <div className="h-full rounded-full bg-profit transition-all" style={{ width: `${(montados / total) * 100}%` }} />
      </div>

      {numero !== null && (
        <div className="mt-3 rounded-xl bg-surface p-3 ring-1 ring-line">
          <div className="flex flex-wrap items-center gap-3">
            <ContadorItens valor={numero} minimo={conhecidos} onChange={setNumero} />
            <Botao
              disabled={salvando}
              onClick={async () => {
                setSalvando(true);
                const falha = await onNumero(numero);
                setSalvando(false);
                setErro(falha);
                if (!falha) setNumero(null);
              }}
            >
              {salvando ? "Salvando…" : "Salvar"}
            </Botao>
            <button type="button" className="text-sm text-muted underline" onClick={() => setNumero(null)}>
              Cancelar
            </button>
          </div>
          {conhecidos > 0 && (
            <p className="mt-2 text-xs text-muted">
              {conhecidos === 1 ? "Já tem 1 item" : `Já tem ${conhecidos} itens`} na lista. Para diminuir mais, tire algum dela.
            </p>
          )}
          {erro && <p className="mt-2 text-sm font-medium text-loss">{erro}</p>}
        </div>
      )}

      <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {fichas.map(({ ficha, pendencia }) => (
          <li key={ficha.id}>
            <button
              type="button"
              aria-current={selecionadaId === ficha.id ? "true" : undefined}
              onClick={() => onAbrir(ficha.id)}
              className={`h-full w-full rounded-xl border p-3 text-left ${
                pendencia ? "border-dashed border-warn/60 bg-card" : "border-line bg-surface"
              } ${selecionadaId === ficha.id ? "ring-2 ring-brand" : "hover:bg-line/30"}`}
            >
              <span className="flex items-start gap-1 text-sm font-semibold leading-snug text-ink">
                <span className="min-w-0 flex-1 break-words">{ficha.nome_prato}</span>
                {!pendencia && <Check size={15} className="mt-0.5 shrink-0 text-profit" aria-label="Montado" />}
              </span>
              {pendencia ? (
                <span className="mt-1 block text-xs font-medium text-warn">{TEXTO_PENDENCIA[pendencia]}</span>
              ) : (
                <span className="mt-1 block text-xs text-muted">
                  custa <strong className="text-brand-deep">{brl(custos.get(ficha.id) ?? 0)}</strong>
                </span>
              )}
            </button>
          </li>
        ))}
        {planejados.map((p) => (
          <li key={p.id} className="relative rounded-xl border border-dashed border-line">
            <button
              type="button"
              disabled={bloqueado}
              onClick={() => onMontar(p)}
              className="h-full w-full rounded-xl p-3 pr-8 text-left hover:bg-line/30 disabled:hover:bg-transparent"
            >
              <span className="block break-words text-sm font-semibold text-muted">{p.nome}</span>
              <span className="mt-1 block text-xs text-muted">Falta montar</span>
            </button>
            <button
              type="button"
              aria-label={`Tirar ${p.nome} da lista`}
              onClick={() => onDescartar(p)}
              className="absolute right-1 top-1 rounded-lg p-1.5 text-muted hover:text-loss"
            >
              <X size={14} />
            </button>
          </li>
        ))}
        {Array.from({ length: vagas }, (_, k) => (
          <li key={`vaga-${k}`}>
            <button
              type="button"
              disabled={bloqueado}
              onClick={onNovo}
              className="h-full w-full rounded-xl border border-dashed border-line p-3 text-left hover:bg-line/30 disabled:hover:bg-transparent"
            >
              <span className="flex items-center gap-1 text-sm font-semibold text-muted">
                <Plus size={14} /> {semNome > MAX_VAGAS ? `${semNome} sem nome` : "Sem nome"}
              </span>
              <span className="mt-1 block text-xs text-muted">Falta montar</span>
            </button>
          </li>
        ))}
      </ul>

      {!bloqueado && proximo && (
        <Botao className="mt-4 w-full" onClick={seguir}>
          {proximo.texto}
        </Botao>
      )}
      {!bloqueado && !proximo && (
        <button type="button" onClick={onNovo} className="mt-4 flex items-center gap-1 text-sm font-semibold text-brand">
          <Plus size={15} /> Novo item
        </button>
      )}
      {!bloqueado && faltaExemplo && (
        <p className="mt-3 text-xs text-muted">
          {t("{Copo} do cardápio padrão só conta quando você troca ou confirma os preços de exemplo, em “O que você compra”.")}
        </p>
      )}
    </Card>
  );
}
