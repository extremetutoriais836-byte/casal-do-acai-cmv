"use client";

import { useMemo, useState } from "react";
import { Bike, Check, Smartphone, TriangleAlert } from "lucide-react";
import { brl, num, parseDecimalBR } from "@/lib/format";
import {
  acharPlataforma,
  precoNoPlano,
  sobraEm100,
  taxaDoPlano,
  PLATAFORMA_PADRAO_ID,
  type Plataforma,
  type PlanoPlataforma,
} from "@/lib/plataformas";
import { Botao, Input, Rotulo } from "@/components/ui";

/**
 * "Em qual app você vende?" — iFood, 99Food, Keeta.
 *
 * Duas fases de propósito: OLHAR e depois USAR. Clicar num app só mostra
 * os planos e quanto o copo sairia em cada um; nada é gravado até o dono
 * apertar "Usar este plano". Assim ele compara antes de trocar o preço
 * de todo o cardápio.
 */

export interface CopoReferencia {
  nome: string;
  /** Custo total do copo (ingredientes + folga + fixo), sem taxa. */
  custoTotal: number;
  metaLucro: number;
}

/** "12" -> "12", "3.2" -> "3,2", "15.2" -> "15,2". */
function pctCurto(n: number): string {
  return Number.isInteger(n) ? String(n) : num(n, 1);
}

export function SeletorPlataforma({
  plataformas,
  plataformaAtual,
  planoAtual,
  taxaAtual,
  copo,
  ocupado,
  onUsar,
}: {
  plataformas: Plataforma[];
  plataformaAtual: string | null;
  planoAtual: string | null;
  /** Taxa que o cálculo usa hoje, em %. */
  taxaAtual: number;
  /** Copo principal, para mostrar o preço em cada plano. null = sem copo montado. */
  copo: CopoReferencia | null;
  ocupado: boolean;
  onUsar: (plataformaId: string, planoId: string | null, taxaPct: number) => Promise<boolean>;
}) {
  const atualId = plataformaAtual ?? PLATAFORMA_PADRAO_ID;
  // Lazy + `key` no pai: ao gravar, remonta já olhando o app em uso.
  const [olhando, setOlhando] = useState(() => atualId);
  const [digitar, setDigitar] = useState(false);
  const [taxaDigitada, setTaxaDigitada] = useState("");
  const [erroTaxa, setErroTaxa] = useState<string | null>(null);

  const plat = acharPlataforma(plataformas, olhando) ?? plataformas[0];
  const emUso = acharPlataforma(plataformas, atualId);
  const planoEmUso = emUso?.planos.find((p) => p.id === planoAtual) ?? null;

  /** Todos os planos de todos os apps, do copo mais barato ao mais caro. */
  const comparativo = useMemo(() => {
    if (!copo) return [];
    return plataformas
      .flatMap((p) =>
        p.planos.map((pl) => ({
          chave: `${p.id}-${pl.id}`,
          app: p.nome,
          plano: pl.nome,
          taxa: taxaDoPlano(pl),
          preco: precoNoPlano(copo.custoTotal, copo.metaLucro, taxaDoPlano(pl)),
        }))
      )
      .sort((a, b) => a.preco - b.preco);
  }, [plataformas, copo]);

  async function usarTaxaDigitada() {
    const t = parseDecimalBR(taxaDigitada);
    if (Number.isNaN(t) || t < 0 || t > 50) {
      setErroTaxa("Digite uma taxa entre 0 e 50 %.");
      return;
    }
    setErroTaxa(null);
    const ok = await onUsar(plat.id, null, t);
    if (ok) setDigitar(false);
  }

  return (
    <div className="mt-3">
      {/* -------- o que está valendo hoje -------- */}
      <p className="rounded-lg bg-surface px-3 py-2 text-xs text-muted ring-1 ring-line">
        Em uso:{" "}
        <strong className="text-ink">
          {emUso?.nome ?? "iFood"}
          {planoEmUso ? ` · ${planoEmUso.nome}` : plataformaAtual ? " · taxa do meu contrato" : ""}
        </strong>{" "}
        — o app fica com <strong className="text-ink">{pctCurto(taxaAtual)} %</strong> de cada venda.
      </p>

      {/* -------- abas: qual app olhar -------- */}
      <div role="tablist" aria-label="Apps de delivery" className="mt-3 flex gap-2 overflow-x-auto">
        {plataformas.map((p) => {
          const ativo = p.id === plat.id;
          return (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={ativo}
              onClick={() => {
                setOlhando(p.id);
                setDigitar(false);
                setErroTaxa(null);
              }}
              className={`flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition-colors ${
                ativo
                  ? "border-brand bg-brand text-white"
                  : "border-line bg-card text-ink hover:border-brand/40"
              }`}
            >
              <span
                aria-hidden
                className="h-2.5 w-2.5 rounded-full ring-1 ring-white/60"
                style={{ backgroundColor: p.cor }}
              />
              {p.nome}
              {p.id === atualId && (
                <span className={`text-[10px] font-bold uppercase ${ativo ? "text-white/80" : "text-profit"}`}>
                  em uso
                </span>
              )}
            </button>
          );
        })}
      </div>

      {plat.aviso && (
        <p
          className={`mt-3 flex items-start gap-2 rounded-lg px-3 py-2 text-xs ${
            plat.tabelaPublica
              ? "bg-surface text-muted ring-1 ring-line"
              : "border border-warn/30 bg-warn-soft text-ink"
          }`}
        >
          <TriangleAlert size={14} className="mt-0.5 shrink-0 text-warn" />
          {plat.aviso}
        </p>
      )}

      {/* -------- planos do app olhado -------- */}
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {plat.planos.map((pl) => (
          <CardPlano
            key={pl.id}
            plano={pl}
            copo={copo}
            emUso={plat.id === atualId && pl.id === planoAtual}
            ocupado={ocupado}
            onUsar={() => onUsar(plat.id, pl.id, taxaDoPlano(pl))}
          />
        ))}
      </div>

      {/* -------- taxa do contrato -------- */}
      <div className="mt-3">
        {!digitar ? (
          <button
            type="button"
            onClick={() => setDigitar(true)}
            className="text-xs font-medium text-brand underline hover:text-brand-vivid"
          >
            Meu contrato com o {plat.nome} é diferente — quero digitar a taxa
          </button>
        ) : (
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex-1">
              <Rotulo ajuda="Comissão + pagamento online, entre 0 e 50">
                Taxa total do meu contrato no {plat.nome} (%)
              </Rotulo>
              <Input
                inputMode="decimal"
                className="w-28"
                value={taxaDigitada}
                placeholder="Ex: 18,5"
                onChange={(e) => setTaxaDigitada(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void usarTaxaDigitada();
                }}
              />
            </label>
            <Botao type="button" disabled={ocupado} onClick={() => void usarTaxaDigitada()}>
              {ocupado ? "Salvando..." : "Usar esta taxa"}
            </Botao>
          </div>
        )}
        {erroTaxa && <p className="mt-1 text-xs font-medium text-loss">{erroTaxa}</p>}
      </div>

      {/* -------- comparativo geral -------- */}
      {comparativo.length > 0 && copo && (
        <details className="mt-4 rounded-xl border border-line bg-surface p-3">
          <summary className="cursor-pointer text-xs font-semibold text-brand">
            Comparar o {copo.nome} em todos os apps
          </summary>
          <p className="mt-2 text-xs text-muted">
            Preço para sobrar {brl(copo.metaLucro)} no bolso, do mais barato ao mais caro.
          </p>
          <ul className="mt-2 divide-y divide-line">
            {comparativo.map((c) => (
              <li key={c.chave} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                <span className="min-w-0 truncate text-ink">
                  {c.app} <span className="text-muted">· {c.plano}</span>
                </span>
                <span className="shrink-0 text-xs text-muted">{pctCurto(c.taxa)} %</span>
                <strong className="w-20 shrink-0 text-right text-ink">{brl(c.preco)}</strong>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function CardPlano({
  plano,
  copo,
  emUso,
  ocupado,
  onUsar,
}: {
  plano: PlanoPlataforma;
  copo: CopoReferencia | null;
  emUso: boolean;
  ocupado: boolean;
  onUsar: () => Promise<boolean>;
}) {
  const taxa = taxaDoPlano(plano);
  const preco = copo ? precoNoPlano(copo.custoTotal, copo.metaLucro, taxa) : null;

  return (
    <div
      className={`flex flex-col rounded-xl border p-4 ${
        emUso ? "border-profit bg-profit/5 ring-1 ring-profit" : "border-line bg-card"
      }`}
    >
      <div className="flex items-center gap-2">
        <span
          className={`flex h-8 w-8 items-center justify-center rounded-lg ${
            emUso ? "bg-profit text-white" : "bg-line text-muted"
          }`}
        >
          {plano.quemEntrega === "loja" ? <Bike size={16} /> : <Smartphone size={16} />}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-ink">{plano.nome}</p>
          <p className="text-xs text-muted">
            {plano.quemEntrega === "loja" ? "Seu motoboy entrega" : "O app entrega"}
          </p>
        </div>
      </div>

      <dl className="mt-3 space-y-1 text-xs">
        <Linha rotulo="Comissão" valor={`${pctCurto(plano.comissaoPct)} %`} />
        <Linha rotulo="Pagamento online" valor={`${pctCurto(plano.pagamentoPct)} %`} />
        <Linha rotulo="Total por venda" valor={`${pctCurto(taxa)} %`} forte />
        <Linha
          rotulo="Mensalidade"
          valor={plano.mensalidade ? brl(plano.mensalidade) : "não cobra"}
        />
      </dl>

      <p className="mt-3 text-xs text-muted">
        De cada {brl(100)} vendidos, chegam{" "}
        <strong className="text-ink">{brl(sobraEm100(taxa))}</strong> na loja.
      </p>
      {copo && preco !== null && Number.isFinite(preco) && (
        <p className="mt-1 text-xs text-muted">
          Seu {copo.nome} sairia a <strong className="text-brand-deep">{brl(preco)}</strong>.
        </p>
      )}
      {plano.observacao && <p className="mt-1 text-[11px] text-muted">{plano.observacao}</p>}

      <div className="mt-auto pt-3">
        {emUso ? (
          <p className="flex items-center gap-1 text-xs font-bold text-profit">
            <Check size={14} /> Plano em uso
          </p>
        ) : (
          <Botao
            type="button"
            variante="secundario"
            disabled={ocupado}
            onClick={() => void onUsar()}
            className="w-full"
          >
            {ocupado ? "Salvando..." : "Usar este plano"}
          </Botao>
        )}
      </div>
    </div>
  );
}

function Linha({ rotulo, valor, forte }: { rotulo: string; valor: string; forte?: boolean }) {
  return (
    <div className="flex justify-between gap-2">
      <dt className="text-muted">{rotulo}</dt>
      <dd className={forte ? "font-bold text-ink" : "text-ink"}>{valor}</dd>
    </div>
  );
}
