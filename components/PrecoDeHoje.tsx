"use client";

import { useState } from "react";
import { AvisoNumero } from "@/components/AvisoNumero";
import { useVocab } from "@/components/AppContext";
import { Card, Input } from "@/components/ui";
import { noCanal, type CanalId } from "@/lib/canais";
import { situacaoDoPreco, type ResultadoCopo } from "@/lib/calculo";
import { brl } from "@/lib/format";
import { lerNumeroBR, numeroParaCampo, textoNumero, type LeituraNumero } from "@/lib/numero";

/** "Quanto você cobra hoje?" e o que sobra nesse preço. */
export function PrecoDeHoje({
  r,
  canal,
  semSugestao,
  incompleto,
  onSalvar,
}: {
  r: ResultadoCopo;
  canal: CanalId;
  /** Lucro pedido ainda sem confirmação: mostra o que sobra, sem sugerir preço. */
  semSugestao: boolean;
  /** Falta algo no copo: a sobra sairia errada, então não mostra nenhuma. */
  incompleto: boolean;
  onSalvar: (v: number) => Promise<boolean>;
}) {
  const { t } = useVocab();
  const [texto, setTexto] = useState(() => (r.precoVenda ? numeroParaCampo(r.precoVenda) : ""));
  const [falha, setFalha] = useState<Extract<LeituraNumero, { ok: false }> | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function gravar(v: number) {
    setFalha(null);
    if (Math.abs(v - (r.precoVenda ?? 0)) < 0.005) return;
    setSalvando(true);
    await onSalvar(v);
    setSalvando(false);
  }

  function salvar() {
    if (!texto.trim()) return void gravar(0); // apagou = não informado
    const l = lerNumeroBR(texto);
    if (!l.ok) return setFalha(l);
    void gravar(l.valor);
  }

  return (
    <Card>
      <label className="flex flex-wrap items-center justify-between gap-3">
        <span>
          <span className="block text-sm font-semibold text-ink">Quanto você cobra hoje?</span>
          <span className="block text-xs text-muted">O preço {t("dest{e|a} {copo}")} {noCanal(canal)}{r.descontoPct > 0 && ", sem o desconto"}. Se ainda não vende, deixe em branco.</span>
        </span>
        <span className="flex items-center gap-1">
          <span className="text-sm font-semibold text-muted">R$</span>
          <Input
            inputMode="decimal"
            className="w-24 text-right font-semibold"
            value={texto}
            disabled={salvando}
            placeholder="Ex: 18,00"
            onChange={(e) => {
              setTexto(e.target.value);
              setFalha(null);
            }}
            onBlur={salvar}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            }}
          />
        </span>
      </label>
      <AvisoNumero
        falha={falha}
        onEscolher={(v) => {
          setTexto(numeroParaCampo(v));
          void gravar(v);
        }}
      />
      {!incompleto && <TextoPrecoAtual r={r} canal={canal} semSugestao={semSugestao} className="mt-3" />}
    </Card>
  );
}

/** A mesma frase em "O que vai em cada copo" e em "Seus preços". */
export function TextoPrecoAtual({
  r,
  canal,
  semSugestao = false,
  className = "",
}: {
  r: ResultadoCopo;
  canal: CanalId;
  semSugestao?: boolean;
  className?: string;
}) {
  const { t } = useVocab();
  const s = situacaoDoPreco(r);
  if (s === "sem_preco" || r.precoVenda === null || r.sobraAtual === null) return null;
  const promocao = r.descontoPct > 0 ? ` com ${textoNumero(r.descontoPct)} % de desconto` : "";
  const cor = s === "cobre" ? "bg-profit-soft" : s === "prejuizo" ? "bg-loss-soft" : "bg-warn-soft";
  return (
    <p className={`rounded-lg px-3 py-2 text-sm text-ink ${cor} ${className}`}>
      {s === "cobre" ? (
        <>
          Seu preço atual {noCanal(canal)}, {brl(r.precoVenda)}{promocao}, já deixa <strong>{brl(r.sobraAtual)}</strong> {t("em cada {copo}")}. Não precisa
          baixar.
        </>
      ) : s === "prejuizo" ? (
        <>
          A {brl(r.precoVenda)} {noCanal(canal)}{promocao}, você <strong>perde {brl(-r.sobraAtual)}</strong> {t("em cada {copo} {vendido|vendida}")}.
          {!semSugestao && <> Para sobrar {brl(r.metaLucro)}, cobre {brl(r.precoTabela)}.</>}
        </>
      ) : (
        <>
          A {brl(r.precoVenda)} {noCanal(canal)}{promocao}, sobram <strong>{brl(r.sobraAtual)}</strong> {t("em cada {copo}")}.
          {!semSugestao && <> Para sobrar {brl(r.metaLucro)}, cobre {brl(r.precoTabela)}.</>}
        </>
      )}
    </p>
  );
}
