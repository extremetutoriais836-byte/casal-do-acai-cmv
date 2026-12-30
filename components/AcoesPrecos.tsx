"use client";

import { useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { ClipboardCheck, Copy, Download, EllipsisVertical, MessageCircle, Printer } from "lucide-react";
import { useVocab } from "@/components/AppContext";
import { tituloCanal } from "@/lib/canais";
import { brl } from "@/lib/format";
import { csvDosPrecos, linkWhatsApp, nomeDoArquivo, textoDaLista, textoEmColunas, type PrecosDoCanal } from "@/lib/precos";

/**
 * Levar os preços embora: papel, WhatsApp, texto e planilha. Tudo sai dos
 * mesmos resultados que a tela mostra.
 */
export function AcoesPrecos({
  canais,
  nomeLoja,
}: {
  /** Só os lugares com preço; o primeiro é o principal. */
  canais: PrecosDoCanal[];
  nomeLoja: string;
}) {
  const { v } = useVocab();
  const [menu, setMenu] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [aMao, setAMao] = useState(false);

  if (!canais[0]?.resultados.length) return null;
  const colunas = textoEmColunas(canais);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(colunas);
      setCopiado(true);
      setTimeout(() => {
        setCopiado(false);
        setMenu(false);
      }, 1500);
    } catch {
      // Navegador antigo ou http: mostra o texto para selecionar à mão.
      setMenu(false);
      setAMao(true);
    }
  }

  function baixar() {
    // BOM: sem ele o Excel em português abre "Açaí" como "AÃ§aÃ­".
    const blob = new Blob(["\ufeff" + csvDosPrecos(canais, v.copo)], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = nomeDoArquivo(nomeLoja);
    a.click();
    URL.revokeObjectURL(url);
    setMenu(false);
  }

  const botao =
    "flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold ring-1 ring-line hover:bg-line/40";
  const opcao = "flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-semibold text-ink hover:bg-line/40";

  return (
    <>
      <div className="mt-4 flex gap-2">
        <button type="button" onClick={() => window.print()} className={`${botao} flex-1 bg-card text-brand-deep`}>
          <Printer size={16} className="shrink-0" /> Imprimir tabela
        </button>
        <a
          href={linkWhatsApp(textoDaLista(canais, nomeLoja, v.copo))}
          target="_blank"
          rel="noopener noreferrer"
          className={`${botao} flex-1 bg-card text-brand-deep`}
        >
          <MessageCircle size={16} className="shrink-0" /> Mandar no WhatsApp
        </a>
        <div
          className="relative"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setMenu(false);
          }}
        >
          <button
            type="button"
            aria-label="Mais opções"
            aria-expanded={menu}
            onClick={() => setMenu((v) => !v)}
            className={`${botao} h-full bg-card text-muted`}
          >
            <EllipsisVertical size={16} />
          </button>
          {menu && (
            <div className="absolute right-0 top-full z-20 mt-1 w-52 overflow-hidden rounded-xl border border-line bg-card shadow-lg">
              <button type="button" onClick={() => void copiar()} className={opcao}>
                {copiado ? <ClipboardCheck size={15} /> : <Copy size={15} />} {copiado ? "Copiado!" : "Copiar lista"}
              </button>
              <button type="button" onClick={baixar} className={`${opcao} border-t border-line`}>
                <Download size={15} /> Baixar planilha
              </button>
            </div>
          )}
        </div>
      </div>
      {aMao && (
        <div className="mt-3">
          <p className="text-xs text-warn">Seu navegador não deixou copiar sozinho. Selecione o texto abaixo.</p>
          <pre className="mt-1 max-h-60 overflow-auto rounded-lg bg-surface p-3 text-xs text-ink ring-1 ring-line">{colunas}</pre>
        </div>
      )}
      <TabelaImpressa canais={canais} nomeLoja={nomeLoja} />
    </>
  );
}

const nada = () => () => {};

/** Só existe no papel (ver "Impressão" em globals.css). Sem a sobra: a folha costuma ficar à vista. */
function TabelaImpressa({ canais, nomeLoja }: { canais: PrecosDoCanal[]; nomeLoja: string }) {
  const noNavegador = useSyncExternalStore(nada, () => true, () => false);
  if (!noNavegador) return null;
  return createPortal(
    <div className="so-impressao">
      <h1>{nomeLoja}</h1>
      <p>Tabela de preços · {new Date().toLocaleDateString("pt-BR")}</p>
      <table>
        <thead>
          <tr>
            <th scope="col">Item</th>
            {canais.map((c) => (
              <th key={c.id} scope="col">
                {tituloCanal(c.id)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {canais[0].resultados.map((r, k) => (
            <tr key={r.fichaId}>
              <th scope="row">{r.nome}</th>
              {canais.map((c) => (
                <td key={c.id}>
                  {brl(c.resultados[k].precoTabela)}
                  {c.resultados[k].descontoPct > 0 && <small>com desconto {brl(c.resultados[k].precoSugerido)}</small>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>,
    document.body
  );
}
