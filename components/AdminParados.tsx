"use client";

import { useState } from "react";
import { MessageCircle } from "lucide-react";
import { Card } from "@/components/ui";
import { linkChamar, mensagemPara, NOME_ETAPA, type LojaParada } from "@/lib/lembrete";

export type LojaParadaAdmin = LojaParada & { ultimaVisita: string };

const POR_VEZ = 10;

/** "Quem parou no meio": quem chamar primeiro, com a mensagem pronta para revisar. */
export function AdminParados({
  lojas,
  lembretesAtivos,
  onLembretes,
}: {
  /** null = não deu para ler. */
  lojas: LojaParadaAdmin[] | null;
  lembretesAtivos: boolean;
  onLembretes: (ativos: boolean) => Promise<boolean>;
}) {
  const [lista, setLista] = useState(lojas ?? []);
  const [todas, setTodas] = useState(false);
  const [ativos, setAtivos] = useState(lembretesAtivos);
  const [falha, setFalha] = useState<string | null>(null);

  async function chamou(l: LojaParadaAdmin) {
    setFalha(null);
    // O WhatsApp abre pelo próprio link; aqui só fica anotado quem abriu e quando.
    const res = await fetch("/api/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restauranteId: l.id, chamada: true }),
      keepalive: true,
    }).catch(() => null);
    if (!res?.ok) return setFalha(`O WhatsApp abriu, mas não ficou anotado que ${l.nome} foi chamado.`);
    setLista((v) => v.map((x) => (x.id === l.id ? { ...x, pediuAjudaEm: null, chamada: { em: new Date().toISOString(), por: "você" } } : x)));
  }

  const visiveis = todas ? lista : lista.slice(0, POR_VEZ);
  const pedidos = lista.filter((l) => l.pediuAjudaEm).length;

  return (
    <Card className="mb-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-ink">
            Quem parou no meio {lista.length > 0 && <span className="text-muted">({lista.length})</span>}
          </h2>
          <p className="mt-1 max-w-xl text-xs text-muted">
            Contas com 2 dias ou mais que não terminaram. “Chamar agora” abre o WhatsApp com a mensagem pronta: revise e
            envie. Nada sai sozinho.
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs font-medium text-ink">
          <input
            type="checkbox"
            checked={ativos}
            onChange={async (e) => {
              const v = e.target.checked;
              setAtivos(v);
              if (!(await onLembretes(v))) setAtivos(!v);
            }}
            className="h-4 w-4 accent-brand"
          />
          Lembrete no app (dias 2, 5 e 10)
        </label>
      </div>

      {pedidos > 0 && (
        <p className="mt-3 rounded-lg bg-warn-soft px-3 py-2 text-sm font-semibold text-ink">
          {pedidos === 1 ? "1 loja pediu ajuda e ainda não foi chamada." : `${pedidos} lojas pediram ajuda e ainda não foram chamadas.`}
        </p>
      )}
      {falha && <p className="mt-3 text-sm font-medium text-loss">{falha}</p>}

      {lojas === null ? (
        <p className="mt-4 text-sm text-loss">Não deu para montar esta lista agora. Atualize a página.</p>
      ) : lista.length === 0 ? (
        <p className="mt-4 text-sm text-muted">Ninguém parado.</p>
      ) : (
        <ul className="mt-4 divide-y divide-line">
          {visiveis.map((l) => {
            const link = linkChamar(l);
            return (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
                <div className="min-w-0 flex-1 basis-64">
                  <p className="break-words text-sm font-semibold text-ink">
                    {l.nome}
                    {l.pediuAjudaEm && (
                      <span className="ml-2 rounded-full bg-warn-soft px-2 py-0.5 text-[11px] font-bold text-warn">pediu ajuda</span>
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {l.dias} dias de uso · última visita {l.ultimaVisita} ·{" "}
                    {l.declarou ? `${l.montados} de ${l.total} itens` : `${l.montados} montados, não disse quantos tem`}
                  </p>
                  <p className="text-xs text-ink">
                    Parou em: <strong>{NOME_ETAPA[l.etapa]}</strong>
                    {l.chamada && (
                      <span className="text-muted">
                        {" "}
                        · chamada em {new Date(l.chamada.em).toLocaleDateString("pt-BR")} por {l.chamada.por}
                      </span>
                    )}
                  </p>
                </div>
                {link ? (
                  <a
                    href={link}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={mensagemPara(l)}
                    onClick={() => void chamou(l)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold ${
                      l.chamada && !l.pediuAjudaEm ? "bg-card text-brand ring-1 ring-line hover:bg-line/40" : "bg-brand text-white hover:bg-brand-vivid"
                    }`}
                  >
                    <MessageCircle size={14} /> {l.chamada && !l.pediuAjudaEm ? "Chamar de novo" : "Chamar agora"}
                  </a>
                ) : (
                  <span className="shrink-0 text-xs font-medium text-muted">sem WhatsApp</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {lista.length > POR_VEZ && (
        <button type="button" onClick={() => setTodas((v) => !v)} className="mt-2 text-sm font-semibold text-brand underline">
          {todas ? "Mostrar menos" : `Ver as ${lista.length}`}
        </button>
      )}
    </Card>
  );
}
