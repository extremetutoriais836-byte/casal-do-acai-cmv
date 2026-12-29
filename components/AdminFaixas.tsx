"use client";

import { useState } from "react";
import { Botao, Input } from "@/components/ui";
import { NOME_CATEGORIA } from "@/lib/categorias";
import { lerNumeroBR, numeroParaCampo } from "@/lib/numero";
import { FAIXAS_INSUMO_PADRAO, unidadeDaFaixa, type FaixaInsumo } from "@/lib/sanidade";

/**
 * Editor das faixas de conferência do custo dos ingredientes
 * (config_app.faixas_insumo). Só gera pergunta "está certo?" para o
 * lojista; nunca bloqueia um valor.
 */
export function AdminFaixas({
  inicial,
  onSalvar,
}: {
  inicial: FaixaInsumo[];
  onSalvar: (faixas: FaixaInsumo[]) => Promise<boolean>;
}) {
  // As linhas são sempre as do padrão; os valores vêm do que está salvo.
  const linhas = FAIXAS_INSUMO_PADRAO;
  const [campos, setCampos] = useState(() => paraCampos(alinhar(inicial)));
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  async function salvar() {
    setAviso(null);
    const faixas: FaixaInsumo[] = [];
    for (let k = 0; k < linhas.length; k++) {
      const f = linhas[k];
      const min = lerNumeroBR(campos[k].min);
      const max = lerNumeroBR(campos[k].max);
      const nome = rotulo(f);
      if (!min.ok || !max.ok) {
        setErro(`${nome}: use números com vírgula, como 0,002 ou 16.`);
        return;
      }
      if (max.valor <= min.valor) {
        setErro(`${nome}: o máximo precisa ser maior que o mínimo.`);
        return;
      }
      faixas.push({ ...f, min: min.valor, max: max.valor });
    }
    setErro(null);
    const ok = await onSalvar(faixas);
    if (ok) setAviso("Faixas salvas.");
    else setErro("Não foi possível salvar. Tente de novo.");
  }

  return (
    <div>
      <p className="mb-1 mt-6 text-sm font-semibold text-brand-deep">
        Faixas de conferência dos ingredientes
      </p>
      <p className="mb-3 text-xs text-muted">
        Quando o custo de um ingrediente sai da faixa, o app só pergunta ao lojista se está certo —
        não bloqueia. Cada faixa vale para a unidade indicada; ingrediente em outra unidade ou sem
        categoria reconhecida não é conferido.
      </p>
      <div>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="py-1 pr-2 font-medium">Categoria</th>
              <th className="py-1 pr-2 font-medium">Mínimo</th>
              <th className="py-1 font-medium">Máximo</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((f, k) => (
              <tr key={`${f.categoria}-${f.item ?? ""}-${f.por}`} className="border-t border-line">
                <td className="py-1.5 pr-2 text-ink">
                  {rotulo(f)}
                  <span className="block text-[11px] text-muted">{unidadeDaFaixa(f.por)}</span>
                </td>
                <td className="py-1.5 pr-2">
                  <Input
                    inputMode="decimal"
                    className="w-20"
                    aria-label={`Mínimo de ${rotulo(f)}`}
                    value={campos[k].min}
                    onChange={(e) => setCampos(trocar(campos, k, "min", e.target.value))}
                  />
                </td>
                <td className="py-1.5">
                  <Input
                    inputMode="decimal"
                    className="w-20"
                    aria-label={`Máximo de ${rotulo(f)}`}
                    value={campos[k].max}
                    onChange={(e) => setCampos(trocar(campos, k, "max", e.target.value))}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {erro && <p className="mt-2 text-sm font-medium text-loss">{erro}</p>}
      {aviso && <p className="mt-2 text-sm font-medium text-profit">{aviso}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Botao variante="secundario" onClick={() => void salvar()}>
          Salvar faixas
        </Botao>
        <Botao variante="secundario" onClick={() => setCampos(paraCampos(FAIXAS_INSUMO_PADRAO))}>
          Voltar ao padrão
        </Botao>
      </div>
    </div>
  );
}

function rotulo(f: FaixaInsumo): string {
  const cat = NOME_CATEGORIA[f.categoria];
  if (f.item) return `${cat}: ${f.item}`;
  return f.categoria === "fruta" ? `${cat}: as outras` : cat;
}

/** Valores salvos na ordem das linhas do padrão (o que faltar, vem do padrão). */
function alinhar(salvas: FaixaInsumo[]): FaixaInsumo[] {
  return FAIXAS_INSUMO_PADRAO.map(
    (p) => salvas.find((s) => s.categoria === p.categoria && s.por === p.por && (s.item ?? "") === (p.item ?? "")) ?? p
  );
}

function paraCampos(faixas: FaixaInsumo[]) {
  return faixas.map((f) => ({ min: numeroParaCampo(f.min), max: numeroParaCampo(f.max) }));
}

function trocar(campos: { min: string; max: string }[], k: number, lado: "min" | "max", v: string) {
  return campos.map((c, i) => (i === k ? { ...c, [lado]: v } : c));
}
