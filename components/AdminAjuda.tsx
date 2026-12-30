"use client";

import { useState } from "react";
import { Botao, Input, Rotulo } from "@/components/ui";
import type { ConviteGestao } from "@/lib/ajuda";
import { mascaraTelefone, telefoneParaArmazenar, telefoneParaExibir, telefoneValido } from "@/lib/format";

/** WhatsApp de ajuda e convite da gestão. Vazio = não aparece no app. */
export function AdminAjuda({
  numero,
  convite,
  onSalvar,
}: {
  numero: string | null;
  convite: ConviteGestao | null;
  onSalvar: (chave: string, valor: unknown) => Promise<boolean>;
}) {
  const [fone, setFone] = useState(() => (numero ? telefoneParaExibir(numero) : ""));
  const [titulo, setTitulo] = useState(convite?.titulo ?? "");
  const [texto, setTexto] = useState(convite?.texto ?? "");
  const [erro, setErro] = useState<string | null>(null);

  async function salvar() {
    if (fone && !telefoneValido(fone)) return setErro("Confira o número: DDD e telefone.");
    if (Boolean(titulo.trim()) !== Boolean(texto.trim())) return setErro("Preencha o título e o texto do convite, ou deixe os dois vazios.");
    if (titulo.trim() && !fone) return setErro("O convite abre o WhatsApp: preencha também o número.");
    setErro(null);
    const ok = await onSalvar("whatsapp_ajuda", fone ? telefoneParaArmazenar(fone) : "");
    if (ok) await onSalvar("convite_gestao", titulo.trim() ? { titulo: titulo.trim(), texto: texto.trim() } : {});
  }

  return (
    <div className="mt-6">
      <p className="mb-1 text-sm font-semibold text-brand-deep">Ajuda e convite</p>
      <p className="mb-3 text-xs text-muted">
        O número aparece no menu e no fim de cada tela, e abre o WhatsApp do lojista com a primeira frase pronta. O convite
        aparece no fim de Seus preços. Vazio, não aparece nada.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          <Rotulo>WhatsApp da Locus</Rotulo>
          <Input inputMode="tel" value={fone} onChange={(e) => setFone(mascaraTelefone(e.target.value))} placeholder="(11) 98765-4321" />
        </label>
        <label>
          <Rotulo>Título do convite</Rotulo>
          <Input maxLength={80} value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex: Quer vender mais no iFood?" />
        </label>
        <label className="sm:col-span-2">
          <Rotulo>Texto do convite</Rotulo>
          <Input maxLength={200} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ex: A Locus cuida do seu cardápio e das suas campanhas." />
        </label>
      </div>
      {erro && <p className="mt-2 text-sm font-medium text-loss">{erro}</p>}
      <Botao className="mt-3" onClick={() => void salvar()}>
        Salvar ajuda e convite
      </Botao>
    </div>
  );
}
