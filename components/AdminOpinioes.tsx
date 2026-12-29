"use client";

import { useEffect, useState } from "react";
import { MessageCircle } from "lucide-react";
import { Card } from "@/components/ui";
import { dataBR } from "@/lib/format";

/** Painel: o que os lojistas responderam em "Dar minha opinião". */

interface Opiniao {
  id: string;
  nota: number;
  mudou_preco: boolean | null;
  comentario: string | null;
  pode_chamar: boolean;
  origem: string;
  criado_em: string;
  restaurantes: { nome: string; nome_loja: string | null; telefone: string | null } | null;
}

export function AdminOpinioes() {
  const [lista, setLista] = useState<Opiniao[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const r = await fetch("/api/admin/feedback").catch(() => null);
      const d = ((await r?.json().catch(() => ({}))) ?? {}) as { feedbacks?: Opiniao[]; erro?: string };
      setLista(d.feedbacks ?? []);
      if (!r?.ok) setErro(d.erro ?? "Falha ao ler as opiniões.");
    })();
  }, []);

  if (lista === null) return null;
  const media = lista.length ? lista.reduce((a, o) => a + o.nota, 0) / lista.length : 0;
  const responderam = lista.filter((o) => o.mudou_preco !== null);
  const mudaram = responderam.filter((o) => o.mudou_preco).length;

  return (
    <Card className="mb-8">
      <h2 className="text-sm font-bold text-ink">Opinião dos lojistas</h2>
      {erro ? (
        <p className="mt-2 text-sm font-medium text-loss">{erro}</p>
      ) : lista.length === 0 ? (
        <p className="mt-1 text-xs text-muted">
          Ninguém respondeu ainda. Ao dar dias grátis a um cliente, deixe marcado “Pedir a opinião dele”.
        </p>
      ) : (
        <>
          <p className="mt-1 text-xs text-muted">
            Nota média <strong className="text-ink">{media.toFixed(1).replace(".", ",")}</strong> de 5 em{" "}
            {lista.length} {lista.length === 1 ? "resposta" : "respostas"}
            {responderam.length > 0 && ` · ${mudaram} de ${responderam.length} mudaram algum preço`}
          </p>
          <ul className="mt-4 max-h-96 divide-y divide-line overflow-y-auto border-t border-line">
            {lista.map((o) => (
              <li key={o.id} className="py-3">
                <p className="flex flex-wrap items-center gap-x-2 text-sm text-ink">
                  <strong>{o.nota}/5</strong>
                  <span>{o.restaurantes?.nome_loja || o.restaurantes?.nome || "Conta"}</span>
                  <span className="text-xs text-muted">
                    {dataBR(o.criado_em)}
                    {o.mudou_preco !== null && (o.mudou_preco ? " · mudou preço" : " · não mudou preço")}
                    {o.origem === "dias_extras" && " · ganhou dias extras"}
                  </span>
                  {o.pode_chamar && o.restaurantes?.telefone && (
                    <a
                      href={`https://wa.me/${o.restaurantes.telefone}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:text-brand-vivid"
                    >
                      <MessageCircle size={13} /> pode chamar
                    </a>
                  )}
                </p>
                {o.comentario && <p className="mt-1 whitespace-pre-wrap text-sm text-muted">{o.comentario}</p>}
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
