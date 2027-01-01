"use client";

import { useState } from "react";
import { Bike, Smartphone } from "lucide-react";
import { useApp, useVocab } from "@/components/AppContext";
import { CampoNumero } from "@/components/CampoNumero";
import { Card, Dica } from "@/components/ui";
import {
  cobraEntrega,
  doCanal,
  entregaPorItem,
  faltaEntrega,
  gravarCanal,
  noCanal,
  recusaDesligar,
  tituloCanal,
  trocarModelo,
  TAXA_MAXIMA,
  type Canal,
} from "@/lib/canais";
import { DESCONTO_MAXIMO } from "@/lib/calculo";
import { traduzErroBanco } from "@/lib/erros";
import { brl } from "@/lib/format";
import { plataformaPorId, textoTaxa } from "@/lib/plataformas";
import { supabase } from "@/lib/supabase";

/** "Onde você vende?": liga cada lugar e diz quanto ele fica de cada venda. */
export function OndeVende({ onErro }: { onErro: (m: string | null) => void }) {
  const { restaurante, canais, recarregarRestaurante } = useApp();
  const { t } = useVocab();
  const [salvando, setSalvando] = useState<string | null>(null);
  const [recusa, setRecusa] = useState<{ id: string; texto: string } | null>(null);

  if (!restaurante) return null;

  async function salvar(novo: Canal): Promise<boolean> {
    if (!restaurante) return false;
    onErro(null);
    setRecusa(null);
    if (restaurante.canais === null) {
      // Sem saber o que está gravado, salvar poderia passar por cima.
      onErro("Não deu para carregar onde você vende. Confira a internet e tente de novo.");
      await recarregarRestaurante();
      return false;
    }
    setSalvando(novo.id);
    const erro = await gravarCanal(supabase, restaurante.id, canais, novo, restaurante.canais.length === 0);
    if (erro) {
      console.error("[onde vende] gravar:", erro);
      onErro(traduzErroBanco(erro, "salvar onde você vende"));
    }
    await recarregarRestaurante();
    setSalvando(null);
    return !erro;
  }

  function alternar(c: Canal) {
    if (c.ativo) {
      const motivo = recusaDesligar(canais, c.id);
      if (motivo) {
        const pendente = canais.find((x) => x.ativo && x.taxa === null);
        setRecusa({
          id: c.id,
          texto:
            motivo === "sem_taxa" && pendente
              ? `Digite a taxa ${doCanal(pendente.id)} antes de desligar este.`
              : "Deixe pelo menos um lugar ligado.",
        });
        return;
      }
    }
    void salvar({ ...c, ativo: !c.ativo });
  }

  return (
    <Card tour="loja-entrega">
      <h2 className="flex items-center text-sm font-bold text-ink">
        Onde você vende?
        <Dica>
          Cada lugar fica com uma parte da venda, por isso {t("{o mesmo|a mesma} {copo}")} tem um preço em cada um. As taxas são de
          referência; se o seu contrato for diferente, digite a sua.
        </Dica>
      </h2>
      <p className="mt-1 text-xs text-muted">Ligue todos. Você vê o preço certo para cada lugar.</p>

      <ul className="mt-3 divide-y divide-line">
        {canais.map((c) => (
          <li key={c.id} className="py-3">
            <div className="flex items-center justify-between gap-3">
              <span id={`canal-${c.id}`} className="text-sm font-bold text-ink">
                {tituloCanal(c.id)}
              </span>
              <span className="flex items-center gap-2">
                {salvando === c.id && <span className="text-xs text-muted">Salvando…</span>}
                <button
                  type="button"
                  role="switch"
                  aria-checked={c.ativo}
                  aria-labelledby={`canal-${c.id}`}
                  disabled={salvando !== null}
                  onClick={() => alternar(c)}
                  className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-60 ${
                    c.ativo ? "bg-brand" : "bg-line"
                  }`}
                >
                  <span
                    className={`absolute left-1 top-1 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                      c.ativo ? "translate-x-5" : ""
                    }`}
                  />
                </button>
              </span>
            </div>
            {recusa?.id === c.id && (
              <p role="alert" className="mt-1 text-xs font-medium text-loss">
                {recusa.texto}
              </p>
            )}
            {c.ativo &&
              (c.id === "balcao" ? (
                <Balcao c={c} ocupado={salvando !== null} onSalvar={salvar} />
              ) : (
                <AppLigado c={c} ocupado={salvando !== null} onSalvar={salvar} />
              ))}
            {c.ativo && c.taxa !== null && <Desconto c={c} ocupado={salvando !== null} onSalvar={salvar} />}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Desconto({ c, ocupado, onSalvar }: { c: Canal; ocupado: boolean; onSalvar: (c: Canal) => Promise<boolean> }) {
  return (
    <div className="mt-2 rounded-xl bg-surface p-3 ring-1 ring-line">
      <p className="mb-1 text-xs font-semibold text-ink">Costuma dar desconto {noCanal(c.id)}? (se quiser)</p>
      <CampoNumero
        key={`desconto-${c.id}-${c.descontoPct}`}
        inicial={c.descontoPct || null}
        sufixo="% de desconto"
        placeholder="Ex: 20"
        largura="w-24"
        rotuloAria={`Desconto habitual ${noCanal(c.id)}, em porcentagem`}
        ocupado={ocupado}
        validar={(n) => (n > DESCONTO_MAXIMO ? `Digite um desconto de até ${DESCONTO_MAXIMO} %.` : null)}
        onSalvar={(n) => onSalvar({ ...c, descontoPct: n })}
      />
      <p className="mt-1 text-[11px] text-muted">
        {c.descontoPct > 0
          ? "O preço da tabela sobe para ainda sobrar o que você quer depois do desconto."
          : "Deixe em branco se não dá desconto sempre."}
        {c.id !== "balcao" && " Conte só a parte que sai do seu bolso."}
      </p>
    </div>
  );
}

function Balcao({ c, ocupado, onSalvar }: { c: Canal; ocupado: boolean; onSalvar: (c: Canal) => Promise<boolean> }) {
  return (
    <div className="mt-2 rounded-xl bg-surface p-3 ring-1 ring-line">
      <p className="mb-1 text-xs font-semibold text-ink">Taxa da maquininha (se quiser)</p>
      <CampoNumero
        key={`balcao-${c.taxa}`}
        inicial={c.taxa || null}
        sufixo="%"
        placeholder="Ex: 2"
        largura="w-24"
        rotuloAria="Taxa da maquininha, em porcentagem"
        ocupado={ocupado}
        validar={(n) => (n > TAXA_MAXIMA ? `Digite uma taxa de até ${TAXA_MAXIMA} %.` : null)}
        onSalvar={(n) => onSalvar({ ...c, taxa: n })}
      />
    </div>
  );
}

function AppLigado({ c, ocupado, onSalvar }: { c: Canal; ocupado: boolean; onSalvar: (c: Canal) => Promise<boolean> }) {
  const { config, restaurante, principal } = useApp();
  if (c.id === "balcao") return null;

  const info = plataformaPorId(c.id);
  const plano = info.planos.find((p) => p.modelo === c.modelo) ?? info.planos[0];
  const referencia = config.taxasPlataformas[c.id][c.modelo];
  const diferente = c.taxa !== null && referencia !== null && Math.abs(c.taxa - referencia) > 0.005;
  // Conta de antes da escolha de app: a taxa é a antiga, que ninguém conferiu.
  const nuncaConferiu = principal?.id === c.id && !restaurante?.plataforma && restaurante?.canais?.length !== 0;

  return (
    <div className="mt-2">
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={`Quem entrega ${noCanal(c.id)}`}>
        {info.planos.map((p) => (
          <button
            key={p.modelo}
            type="button"
            role="radio"
            aria-checked={c.modelo === p.modelo}
            disabled={ocupado}
            onClick={() => {
              if (c.modelo !== p.modelo) void onSalvar(trocarModelo(c, p.modelo, config.taxasPlataformas));
            }}
            className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm font-bold transition-colors disabled:opacity-60 ${
              c.modelo === p.modelo ? "border-brand bg-brand/5 text-ink ring-1 ring-brand" : "border-line bg-card text-ink hover:border-brand/40"
            }`}
          >
            {p.modelo === "propria" ? <Bike size={16} className="shrink-0" /> : <Smartphone size={16} className="shrink-0" />}
            {p.modelo === "propria" ? "Eu entrego" : p.quemEntrega}
          </button>
        ))}
      </div>

      <div className={`mt-2 rounded-xl p-3 ring-1 ${c.taxa === null ? "bg-warn-soft ring-warn/30" : "bg-surface ring-line"}`}>
        <p className="mb-1 text-xs font-semibold text-ink">{c.taxa === null ? "Digite sua taxa" : `${c.id === "keeta" ? "A" : "O"} ${info.nome} fica com`}</p>
        <CampoNumero
          key={`taxa-${c.id}-${c.modelo}-${c.taxa}`}
          inicial={c.taxa}
          sufixo="% da venda"
          placeholder="Ex: 20"
          largura="w-24"
          vazio="volta"
          rotuloAria={`Taxa ${doCanal(c.id)}, em porcentagem`}
          ocupado={ocupado}
          validar={(n) => (n <= 0 || n > TAXA_MAXIMA ? `Digite uma taxa entre 1 e ${TAXA_MAXIMA} %.` : null)}
          onSalvar={(n) => onSalvar({ ...c, taxa: n })}
        />
        {c.taxa === null ? (
          <p className="mt-2 text-xs text-ink">
            A {info.nome} não divulga a comissão. Some a do seu contrato com os 3,2 % do pagamento pelo app. Sem ela, a
            gente não mostra preço.
          </p>
        ) : diferente && referencia !== null ? (
          <p className="mt-2 text-xs text-muted">
            {nuncaConferiu ? "Esta é a taxa que a sua conta já usava." : "Você digitou esta taxa."} A de referência é{" "}
            {textoTaxa(referencia)}.{" "}
            <button
              type="button"
              disabled={ocupado}
              onClick={() => void onSalvar({ ...c, taxa: referencia })}
              className="font-semibold text-brand underline"
            >
              Usar {textoTaxa(referencia)}
            </button>
            {nuncaConferiu && (
              <>
                {" ou "}
                <button
                  type="button"
                  disabled={ocupado}
                  onClick={() => void onSalvar(c)}
                  className="font-semibold text-brand underline"
                >
                  manter {textoTaxa(c.taxa)}
                </button>
              </>
            )}
          </p>
        ) : (
          <p className="mt-2 text-[11px] text-muted">{referencia === null ? "A taxa que você digitou." : `${plano.nome}: ${plano.composicao}.`}</p>
        )}
        {plano.aviso && !cobraEntrega(c) && <p className="mt-1 text-[11px] text-muted">{plano.aviso}</p>}
      </div>

      {cobraEntrega(c) && (
        <div className={`mt-2 rounded-xl p-3 ring-1 ${faltaEntrega(c) ? "bg-warn-soft ring-warn/30" : "bg-surface ring-line"}`}>
          {faltaEntrega(c) && <p className="mb-2 text-xs font-bold text-ink">Falta o custo da entrega</p>}
          <p className="mb-1 text-xs font-semibold text-ink">Quanto a 99 cobra de você para entregar cada pedido?</p>
          <CampoNumero
            key={`entrega-${c.custoPorPedido}`}
            inicial={c.custoPorPedido || null}
            prefixo="R$"
            placeholder="Ex: 8,50"
            largura="w-24"
            vazio="volta"
            rotuloAria="Custo da entrega por pedido"
            ocupado={ocupado}
            validar={(n) => (n > 100 ? "Digite um valor de até R$ 100,00." : null)}
            onSalvar={(n) => onSalvar({ ...c, custoPorPedido: n })}
          />
          <p className="mt-1 text-[11px] text-muted">
            Costuma ir de R$ 4,50 (até 3 km) a R$ 8,50 (7 a 8 km). Se você também paga parte do frete do cliente, some
            aqui. Confira no extrato.
          </p>

          <p className="mb-1 mt-3 text-xs font-semibold text-ink">Quantos itens saem em cada pedido, em média?</p>
          <CampoNumero
            key={`itens-${c.itensPorPedido}`}
            inicial={c.itensPorPedido}
            sufixo={c.itensPorPedido === 1 ? "item" : "itens"}
            placeholder="Ex: 2"
            largura="w-24"
            vazio="volta"
            rotuloAria="Itens por pedido no 99Food"
            ocupado={ocupado}
            validar={(n) => (n < 1 || n > 100 ? "Digite de 1 a 100 itens." : null)}
            onSalvar={(n) => onSalvar({ ...c, itensPorPedido: n })}
          />
          {c.custoPorPedido > 0 && (
            <p className="mt-2 text-xs text-ink">
              Isso põe <strong>{brl(entregaPorItem(c))}</strong> de entrega em cada item.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
