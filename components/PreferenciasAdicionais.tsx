"use client";

import { Select } from "@/components/ui";
import type { DadosCardapio, FichaRow, InsumoRow } from "@/lib/cardapio";
import { textoNumero } from "@/lib/numero";

export interface MudancaAdicionais {
  item?: { id: string; quase_sempre: boolean };
  ficha?: { adicionais_media_qtd?: number | null; adicional_repete?: boolean };
}

/** O cardápio como fica depois da mudança, para a tela responder ao toque antes de salvar. */
export function comMudanca(dados: DadosCardapio, fichaId: string, m: MudancaAdicionais): DadosCardapio {
  return {
    ...dados,
    fichas: dados.fichas.map((f) =>
      f.id !== fichaId
        ? f
        : { ...f, ...m.ficha, itens: f.itens.map((i) => (i.id === m.item?.id ? { ...i, quase_sempre: m.item.quase_sempre } : i)) }
    ),
  };
}

/** O que o cliente costuma pegar: é a estimativa do lojista que a conta nova usa. */
export function PreferenciasAdicionais({
  ficha,
  insumoPorId,
  ocupado,
  onMudar,
}: {
  ficha: FichaRow;
  insumoPorId: Map<string, InsumoRow>;
  ocupado: boolean;
  onMudar: (m: MudancaAdicionais) => void;
}) {
  const adicionais = ficha.itens.filter((i) => i.tipo === "adicional_gratis");
  const max = ficha.adicionais_gratis_max ?? 0;
  if (adicionais.length === 0 || max === 0) return null;

  const teto = ficha.adicional_repete ? max : Math.min(max, adicionais.length);
  const media = ficha.adicionais_media_qtd == null ? null : Number(ficha.adicionais_media_qtd);
  const pega = Math.min(teto, media ?? teto);
  const marcados = adicionais.filter((i) => i.quase_sempre).length;
  // De meio em meio, até o máximo; mais o valor gravado, se for outro.
  const opcoes = Array.from({ length: Math.max(0, teto * 2 - 1) }, (_, k) => (k + 1) / 2);
  if (media !== null && media < teto && !opcoes.includes(media)) opcoes.push(media);

  return (
    <fieldset className="rounded-xl bg-surface p-3 ring-1 ring-line">
      <legend className="sr-only">O que o cliente costuma pegar em {ficha.nome_prato}</legend>
      <p className="text-xs font-bold text-ink">O que quase todo mundo pega?</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {adicionais.map((i) => (
          <label
            key={i.id}
            className={`flex cursor-pointer items-center gap-2 rounded-full px-3 py-2 text-sm font-semibold ring-1 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand ${
              i.quase_sempre ? "bg-brand text-white ring-brand" : "bg-card text-ink ring-line"
            } ${ocupado ? "opacity-60" : ""}`}
          >
            <input
              type="checkbox"
              className="sr-only"
              disabled={ocupado}
              checked={i.quase_sempre ?? false}
              onChange={(e) => onMudar({ item: { id: i.id, quase_sempre: e.target.checked } })}
            />
            {i.quase_sempre && <span aria-hidden="true">✓</span>}
            {insumoPorId.get(i.insumo_id)?.nome ?? "Ingrediente removido"}
          </label>
        ))}
      </div>
      {marcados > pega && (
        <p className="mt-2 text-xs font-medium text-warn">
          Você marcou {marcados}, mas o cliente pega {textoNumero(pega)}. A gente divide entre os marcados.
        </p>
      )}

      <label className="mt-3 flex flex-wrap items-center gap-2 text-sm text-ink">
        <span>Quantos ele costuma pegar?</span>
        <Select
          className="w-44"
          disabled={ocupado}
          value={media === null || media >= teto ? "" : String(media)}
          onChange={(e) => onMudar({ ficha: { adicionais_media_qtd: e.target.value === "" ? null : Number(e.target.value) } })}
        >
          <option value="">{textoNumero(teto)} (o máximo)</option>
          {opcoes.sort((a, b) => a - b).map((n) => (
            <option key={n} value={String(n)}>
              {textoNumero(n)}
            </option>
          ))}
        </Select>
      </label>

      <label className="mt-3 flex items-center gap-2 text-sm text-ink">
        <input
          type="checkbox"
          className="h-4 w-4 accent-brand"
          disabled={ocupado}
          checked={ficha.adicional_repete ?? false}
          onChange={(e) => onMudar({ ficha: { adicional_repete: e.target.checked } })}
        />
        O cliente pode repetir o mesmo adicional
      </label>
    </fieldset>
  );
}
