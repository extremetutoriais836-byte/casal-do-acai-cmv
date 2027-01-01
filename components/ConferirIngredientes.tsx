"use client";

import { useState } from "react";
import { useVocab } from "@/components/AppContext";
import { supabase } from "@/lib/supabase";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Card } from "@/components/ui";
import type { InsumoRow } from "@/lib/cardapio";
import { contaDaLista, textoCompraSalva } from "@/lib/compra";
import type { Conferencia } from "@/lib/conferencia";
import { traduzErroBanco } from "@/lib/erros";
import { brl } from "@/lib/format";

/**
 * "5 de 14 conferidos": um preço de exemplo só vira preço da loja quando o
 * lojista troca, confirma ou diz que não usa.
 */
export function ConferirIngredientes({
  conferencia,
  onTrocar,
  onMudou,
}: {
  conferencia: Conferencia;
  onTrocar: (i: InsumoRow) => void;
  /** Recarrega a lista depois de gravar. */
  onMudou: () => Promise<void>;
}) {
  const { t } = useVocab();
  const { conferidos, total, porConferir } = conferencia;
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [tirar, setTirar] = useState<InsumoRow | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function gravar(i: InsumoRow, acao: () => PromiseLike<{ error: { hint?: string | null } | null }>) {
    setErro(null);
    setOcupado(i.id);
    const { error } = await acao();
    if (error) {
      console.error("[conferir ingrediente]", error);
      setErro(
        error.hint === "em_copo_proprio"
          ? `${i.nome} ${t("está {num|numa} {copo} que você criou. Tire d{ele|ela} primeiro, em “O que vai em cada {copo}”.")}`
          : error.hint === "em_receita"
            ? `${i.nome} está numa receita sua. Tire dela primeiro, em “O que você faz na loja”.`
            : traduzErroBanco(error, "salvar")
      );
    } else {
      await onMudou();
    }
    setOcupado(null);
  }

  return (
    <Card className="mb-6" tour="conferir-ingredientes">
      <h2 className="text-base font-extrabold text-brand-deep">
        {conferidos} de {total} conferidos
      </h2>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-line">
        <div className="h-full rounded-full bg-profit transition-all" style={{ width: `${total ? (conferidos / total) * 100 : 0}%` }} />
      </div>
      {porConferir.length > 0 && (
        <p className="mt-2 text-xs text-muted">
          {t("Os preços abaixo são de exemplo. Diga se é o que você paga, para o preço d{os|as} {copos} sair certo.")}
        </p>
      )}
      {erro && (
        <p className="mt-2 text-sm font-medium text-loss" role="alert">
          {erro}
        </p>
      )}
      <ul className="mt-2 divide-y divide-line">
        {porConferir.map(({ insumo: i, bloqueado }) => {
          const conta = contaDaLista(i);
          return (
            <li key={i.id} className="py-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 break-words text-sm font-semibold text-ink">{i.nome}</span>
                <span className="shrink-0 text-sm font-bold text-brand-deep">{brl(i.preco_pago)}</span>
              </div>
              <p className="text-xs text-muted">{textoCompraSalva(i)}</p>
              {conta && <p className="text-xs text-muted">{conta}</p>}
              {bloqueado && <p className="text-xs font-medium text-loss">Falta o preço ou a quantidade.</p>}
              <div className="mt-2 flex flex-wrap gap-2">
                <Acao onClick={() => onTrocar(i)} disabled={ocupado !== null} destaque rotulo={`Trocar ${i.nome}`}>
                  Trocar
                </Acao>
                {!bloqueado && (
                  <Acao
                    disabled={ocupado !== null}
                    rotulo={`É isso mesmo que eu pago: ${i.nome}`}
                    onClick={() =>
                      void gravar(i, () =>
                        supabase.from("insumos").update({ conferido_em: new Date().toISOString() }).eq("id", i.id)
                      )
                    }
                  >
                    {ocupado === i.id ? "Salvando…" : "É isso mesmo"}
                  </Acao>
                )}
                <Acao onClick={() => setTirar(i)} disabled={ocupado !== null} rotulo={`Não uso ${i.nome}`}>
                  Não uso
                </Acao>
              </div>
            </li>
          );
        })}
      </ul>

      <ConfirmDialog
        aberto={tirar !== null}
        titulo={`Você não usa ${tirar?.nome ?? ""}?`}
        mensagem={t("Ele sai d{os|as} {copos} do cardápio padrão e some da lista. Não é apagado: dá para voltar a usar, no fim desta página.")}
        confirmarLabel="Não uso"
        perigo={false}
        onCancelar={() => setTirar(null)}
        onConfirmar={() => {
          const alvo = tirar!;
          setTirar(null);
          void gravar(alvo, () => supabase.rpc("ocultar_insumo", { p_insumo_id: alvo.id }));
        }}
      />
    </Card>
  );
}

function Acao({
  children,
  destaque = false,
  rotulo,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { destaque?: boolean; rotulo: string }) {
  return (
    <button
      type="button"
      aria-label={rotulo}
      {...props}
      className={`rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-60 ${
        destaque ? "bg-brand text-white hover:bg-brand-vivid" : "bg-line/60 text-ink hover:bg-line"
      }`}
    >
      {children}
    </button>
  );
}
