"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, MessageCircle } from "lucide-react";
import { Botao, Card, Input, Rotulo } from "@/components/ui";
import { sugerirCodigo, type LinkTeste, type SituacaoLink } from "@/lib/convite";
import { diasGratis } from "@/lib/oferta";

/** Painel: links com dias grátis próprios (/convite/<codigo>). */

type LinkPainel = LinkTeste & { cadastros: number; testes: number; situacao: SituacaoLink };

const SELO: Record<SituacaoLink, { texto: string; cor: string }> = {
  valendo: { texto: "valendo", cor: "bg-profit-soft text-profit" },
  desativado: { texto: "desativado", cor: "bg-line text-muted" },
  expirado: { texto: "venceu", cor: "bg-warn-soft text-warn" },
  esgotado: { texto: "esgotado", cor: "bg-warn-soft text-warn" },
};

const VAZIO = { nome: "", codigo: "", dias: "30", limite: "", expira: "" };

export function AdminLinks() {
  const [links, setLinks] = useState<LinkPainel[] | null>(null);
  const [f, setF] = useState(VAZIO);
  /** O final do link segue o nome até a pessoa mexer nele. */
  const [codigoProprio, setCodigoProprio] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [copiado, setCopiado] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const r = await fetch("/api/admin/links");
    const d = (await r.json().catch(() => ({}))) as { links?: LinkPainel[]; erro?: string };
    setLinks(d.links ?? []);
    if (!r.ok) setMsg({ ok: false, texto: d.erro ?? "Falha ao ler os links." });
  }, []);

  useEffect(() => {
    void (async () => {
      await carregar();
    })();
  }, [carregar]);

  const endereco = (codigo: string) => `${window.location.origin}/convite/${codigo}`;

  async function copiar(codigo: string) {
    try {
      await navigator.clipboard.writeText(endereco(codigo));
      setCopiado(codigo);
      setTimeout(() => setCopiado(null), 2000);
    } catch {
      setMsg({ ok: false, texto: `Copie à mão: ${endereco(codigo)}` });
    }
  }

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setSalvando(true);
    const r = await fetch("/api/admin/links", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nome: f.nome,
        codigo: f.codigo,
        dias: Number(f.dias),
        limiteUsos: f.limite ? Number(f.limite) : null,
        expiraEm: f.expira || null,
      }),
    }).catch(() => null);
    const d = ((await r?.json().catch(() => ({}))) ?? {}) as { erro?: string; codigo?: string };
    setSalvando(false);
    if (!r?.ok) {
      setMsg({ ok: false, texto: d.erro ?? "Falha ao criar o link." });
      return;
    }
    setF(VAZIO);
    setCodigoProprio(false);
    setMsg({ ok: true, texto: "Link criado." });
    await carregar();
  }

  async function ligar(l: LinkPainel) {
    setMsg(null);
    const r = await fetch("/api/admin/links", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ codigo: l.codigo, ativo: !l.ativo }),
    });
    if (!r.ok) setMsg({ ok: false, texto: "Falha ao salvar." });
    await carregar();
  }

  return (
    <Card className="mb-8">
      <h2 className="text-sm font-bold text-ink">Links com dias grátis próprios</h2>
      <p className="mt-1 text-xs text-muted">
        Quem entra por um link destes vê a página de venda, o cadastro e o cartão com os dias do link, no
        lugar dos dias padrão. Link com mais dias que o padrão precisa de limite e validade.
      </p>

      <form onSubmit={criar} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <label className="sm:col-span-2 lg:col-span-2">
          <Rotulo ajuda="Só você vê">Nome</Rotulo>
          <Input
            value={f.nome}
            maxLength={60}
            onChange={(e) =>
              setF({
                ...f,
                nome: e.target.value,
                codigo: codigoProprio ? f.codigo : sugerirCodigo(e.target.value),
              })
            }
            placeholder="Ex: Clientes da gestão"
          />
        </label>
        <label>
          <Rotulo ajuda="De 1 a 90">Dias grátis</Rotulo>
          <Input
            inputMode="numeric"
            value={f.dias}
            onChange={(e) => setF({ ...f, dias: e.target.value.replace(/\D/g, "").slice(0, 2) })}
          />
        </label>
        <label>
          <Rotulo ajuda="Quantos podem usar">Limite de testes</Rotulo>
          <Input
            inputMode="numeric"
            value={f.limite}
            onChange={(e) => setF({ ...f, limite: e.target.value.replace(/\D/g, "").slice(0, 5) })}
          />
        </label>
        <label>
          <Rotulo ajuda="Último dia do link">Vale até</Rotulo>
          <Input type="date" value={f.expira} onChange={(e) => setF({ ...f, expira: e.target.value })} />
        </label>
        <label className="sm:col-span-2 lg:col-span-4">
          <Rotulo>Final do link</Rotulo>
          <span className="flex items-center gap-1 text-sm text-muted">
            /convite/
            <Input
              value={f.codigo}
              maxLength={40}
              onChange={(e) => {
                setCodigoProprio(true);
                setF({ ...f, codigo: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") });
              }}
              placeholder="clientes-da-gestao"
            />
          </span>
        </label>
        <div className="flex items-end">
          <Botao type="submit" disabled={salvando} className="w-full">
            {salvando ? "Criando…" : "Criar link"}
          </Botao>
        </div>
      </form>
      {msg && (
        <p className={`mt-3 text-sm font-medium ${msg.ok ? "text-profit" : "text-loss"}`}>{msg.texto}</p>
      )}

      {links && links.length > 0 && (
        <ul className="mt-5 divide-y divide-line border-t border-line">
          {links.map((l) => (
            <li key={l.codigo} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <div className="min-w-0 flex-1 basis-60">
                <p className="text-sm font-semibold text-ink">
                  {l.nome}{" "}
                  <span className={`ml-1 rounded-full px-2 py-0.5 text-[11px] ${SELO[l.situacao].cor}`}>
                    {SELO[l.situacao].texto}
                  </span>
                </p>
                <p className="truncate text-xs text-muted">/convite/{l.codigo}</p>
                <p className="text-xs text-muted">
                  {diasGratis(l.dias)} · {l.cadastros} {l.cadastros === 1 ? "cadastro" : "cadastros"} · {l.testes}
                  {l.limite_usos ? ` de ${l.limite_usos}` : ""} {l.testes === 1 && !l.limite_usos ? "teste" : "testes"}
                  {l.expira_em
                    ? ` · até ${new Date(l.expira_em).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`
                    : ""}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Botao variante="secundario" onClick={() => void copiar(l.codigo)}>
                  <span className="flex items-center gap-1.5">
                    {copiado === l.codigo ? <Check size={14} /> : <Copy size={14} />}
                    {copiado === l.codigo ? "Copiado" : "Copiar"}
                  </span>
                </Botao>
                {l.situacao === "valendo" && (
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(
                      `Liberei ${diasGratis(l.dias)} da Calculadora de CMV da Locus para você descobrir o preço certo de cada copo: ${endereco(l.codigo)}`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-line/60 px-4 py-2 text-sm font-semibold text-ink hover:bg-line"
                  >
                    <MessageCircle size={14} /> WhatsApp
                  </a>
                )}
                <Botao variante="secundario" onClick={() => void ligar(l)}>
                  {l.ativo ? "Desativar" : "Reativar"}
                </Botao>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
