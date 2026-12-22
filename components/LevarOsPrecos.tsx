"use client";

import { useState } from "react";
import { ClipboardCheck, Copy, Download } from "lucide-react";

import type { ResultadoCopo } from "@/lib/calculo";
import { csvDosPrecos, nomeDoArquivo, textoDaLista } from "@/lib/precos";

/**
 * O fim da jornada: levar os preços embora.
 *
 * O app terminava mostrando números e parava — o dono via um relatório e
 * não sabia o que fazer com ele. O próximo passo real é ir ao cardápio do
 * iFood e trocar os preços, então a tela entrega a lista pronta.
 *
 * Dois formatos de propósito: copiar resolve no celular (cola no WhatsApp
 * ou nas notas enquanto mexe no cardápio) e a planilha resolve no
 * computador, com a conta aberta para quem quiser conferir.
 */

export function LevarOsPrecos({
  resultados,
  nomeLoja,
  metaLucro,
  taxa,
  nomeApp = "iFood",
}: {
  resultados: ResultadoCopo[];
  nomeLoja: string;
  metaLucro: number;
  taxa: number;
  /** App escolhido em "Minha loja" (iFood, 99Food, Keeta…). */
  nomeApp?: string;
}) {
  const [copiado, setCopiado] = useState(false);
  const [erroCopia, setErroCopia] = useState(false);

  const texto = textoDaLista(resultados, nomeLoja, metaLucro, taxa, nomeApp);

  async function copiar() {
    setErroCopia(false);
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch {
      // Sem permissão de área de transferência (acontece em navegador
      // antigo e em http). O texto fica à mostra para selecionar à mão,
      // em vez de o botão simplesmente não fazer nada.
      setErroCopia(true);
    }
  }

  function baixar() {
    // BOM: sem ele o Excel em português abre "Açaí" como "AÃ§aÃ­".
    const blob = new Blob(["﻿" + csvDosPrecos(resultados)], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = nomeDoArquivo(nomeLoja);
    a.click();
    URL.revokeObjectURL(url);
  }

  if (resultados.length === 0) return null;

  return (
    <div className="rounded-2xl border border-line bg-card p-5">
      <h2 className="text-sm font-bold text-ink">Agora leve para o seu cardápio</h2>
      <p className="mt-1 text-xs text-muted">
        Estes são os preços para digitar no {nomeApp}. Copie para consultar enquanto edita, ou
        baixe a planilha com a conta aberta.
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          onClick={() => void copiar()}
          className="flex items-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-vivid"
        >
          {copiado ? <ClipboardCheck size={15} /> : <Copy size={15} />}
          {copiado ? "Copiado!" : "Copiar lista"}
        </button>
        <button
          onClick={baixar}
          className="flex items-center gap-2 rounded-lg bg-card px-4 py-2.5 text-sm font-semibold text-brand-deep ring-1 ring-line hover:bg-line/40"
        >
          <Download size={15} /> Baixar planilha
        </button>
      </div>

      {erroCopia && (
        <p className="mt-3 text-xs text-warn">
          Seu navegador não deixou copiar automaticamente. Selecione o texto abaixo.
        </p>
      )}

      <pre className="mt-3 overflow-x-auto whitespace-pre-wrap rounded-lg bg-surface px-3 py-3 text-xs leading-relaxed text-ink ring-1 ring-line">
        {texto}
      </pre>
    </div>
  );
}
