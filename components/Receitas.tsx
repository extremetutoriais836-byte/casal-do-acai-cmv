"use client";

import { useState } from "react";
import { ChefHat, Pencil, Plus, Trash2, X } from "lucide-react";
import { useVocab } from "@/components/AppContext";
import { AvisoNumero } from "@/components/AvisoNumero";
import { Botao, Card, Input, Rotulo, Select } from "@/components/ui";
import { custoPor100, rotuloPor100 } from "@/lib/calculo";
import { custoDaReceita, custoUnitarioBase, unidadeBaseDe, type InsumoRow, type ProblemaReceita } from "@/lib/cardapio";
import { categoriaPeloNome } from "@/lib/categorias";
import { traduzErroBanco } from "@/lib/erros";
import { brl } from "@/lib/format";
import { lerNumeroBR, numeroParaCampo, textoNumero, type LeituraNumero } from "@/lib/numero";
import { papelDoInsumo } from "@/lib/papel";
import { categoriaSalva } from "@/lib/sanidade";
import { supabase } from "@/lib/supabase";
import { comoUnidade, converter, dimensao, type UnidadeMedida } from "@/lib/unidades";

type Falha = Extract<LeituraNumero, { ok: false }>;
const falhaTexto = (mensagem: string): Falha => ({ ok: false, motivo: "texto", mensagem });

const PROBLEMA: Record<ProblemaReceita, string> = {
  vazia: "Diga o que vai nela.",
  sumiu: "Um ingrediente saiu da sua lista. Abra e confira.",
  medida: "Um ingrediente mudou de medida. Abra e diga quanto vai de novo.",
  sem_preco: "Um ingrediente está sem preço. Corrija na lista acima.",
};

const UNIDADES: { valor: UnidadeMedida; nome: string }[] = [
  { valor: "g", nome: "g" },
  { valor: "kg", nome: "kg" },
  { valor: "ml", nome: "ml" },
  { valor: "L", nome: "litro" },
  { valor: "un", nome: "unidades" },
];

/** "O que você faz na loja": massa, molho, creme. Vira ingrediente, com o custo sempre atual. */
export function Receitas({
  insumos,
  abertaPara,
  onAbrir,
  onExcluir,
  onSalvo,
  restauranteId,
}: {
  insumos: InsumoRow[];
  /** null = fechado; "nova"; ou o ingrediente que se edita (ou que vai virar receita). */
  abertaPara: "nova" | InsumoRow | null;
  onAbrir: (r: "nova" | InsumoRow | null) => void;
  onExcluir: (i: InsumoRow) => void;
  onSalvo: (mensagem: string) => Promise<void>;
  restauranteId: string;
}) {
  const receitas = insumos.filter((i) => i.receita && !i.oculto);
  return (
    <section className="mt-8" aria-labelledby="receitas">
      <h2 id="receitas" className="flex items-center gap-2 text-base font-extrabold text-brand-deep">
        <ChefHat size={18} className="text-brand" /> O que você faz na loja
      </h2>
      <p className="mt-1 text-sm text-muted">
        Massa, molho, creme, tempero. Diga o que vai e quanto rende: o custo sai sozinho e muda junto com os preços.
      </p>
      {receitas.length > 0 && (
        <ul className="mt-3 space-y-2">
          {receitas.map((i) => (
            <li key={i.id} className="flex items-center justify-between gap-3 rounded-xl border border-line bg-card px-4 py-3">
              <div className="min-w-0">
                <p className="truncate font-semibold text-ink">{i.nome}</p>
                {i.receita_problema ? (
                  <p className="text-xs font-medium text-loss">{PROBLEMA[i.receita_problema]}</p>
                ) : (
                  <p className="text-xs text-muted">
                    Custa {brl(i.preco_pago)} e rende {textoNumero(Number(i.quantidade_embalagem))} {i.unidade_medida}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                {!i.receita_problema && <CustoPorPorcao i={i} />}
                <button type="button" onClick={() => onAbrir(i)} aria-label={`Editar a receita ${i.nome}`} className="rounded-lg p-2 text-muted hover:bg-line/60 hover:text-brand">
                  <Pencil size={16} />
                </button>
                <button type="button" onClick={() => onExcluir(i)} aria-label={`Excluir a receita ${i.nome}`} className="rounded-lg p-2 text-muted hover:bg-loss-soft hover:text-loss">
                  <Trash2 size={16} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {abertaPara === null ? (
        <button type="button" onClick={() => onAbrir("nova")} className="mt-3 flex items-center gap-1 text-sm font-semibold text-brand hover:text-brand-vivid">
          <Plus size={15} /> Nova receita
        </button>
      ) : (
        <FormReceita
          key={abertaPara === "nova" ? "nova" : abertaPara.id}
          original={abertaPara === "nova" ? null : abertaPara}
          insumos={insumos}
          restauranteId={restauranteId}
          onCancelar={() => onAbrir(null)}
          onSalvo={onSalvo}
        />
      )}
    </section>
  );
}

function CustoPorPorcao({ i }: { i: InsumoRow }) {
  const base = unidadeBaseDe(i.unidade_medida);
  return (
    <div className="text-right">
      <p className="font-bold text-brand-deep">{brl(custoPor100(custoUnitarioBase(i), base))}</p>
      <p className="text-[11px] text-muted">{rotuloPor100(base)}</p>
    </div>
  );
}

function FormReceita({
  original,
  insumos,
  restauranteId,
  onCancelar,
  onSalvo,
}: {
  original: InsumoRow | null;
  insumos: InsumoRow[];
  restauranteId: string;
  onCancelar: () => void;
  onSalvo: (mensagem: string) => Promise<void>;
}) {
  const { v } = useVocab();
  const porId = new Map(insumos.map((i) => [i.id, i]));
  const virando = original !== null && !original.receita;
  const gravada = original ? comoUnidade(original.unidade_medida) : null;

  const [nome, setNome] = useState(original?.nome ?? "");
  const [linhas, setLinhas] = useState<{ id: string; texto: string }[]>(() =>
    (original?.itens_receita ?? []).flatMap((r) => {
      const i = porId.get(r.insumo_id);
      // Mudou de medida: o número antigo não vale mais, pede de novo.
      return i && !i.receita ? [{ id: i.id, texto: unidadeBaseDe(i.unidade_medida) === r.unidade ? numeroParaCampo(Number(r.quantidade)) : "" }] : [];
    })
  );
  const [rende, setRende] = useState(() => (original?.receita ? numeroParaCampo(Number(original.quantidade_embalagem)) : ""));
  const [unidade, setUnidade] = useState<UnidadeMedida>(gravada ?? "g");
  const [falhas, setFalhas] = useState<Record<string, Falha>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const usados = new Set(linhas.map((l) => l.id));
  const disponiveis = insumos.filter((i) => !i.receita && !i.oculto && i.id !== original?.id && !usados.has(i.id) && papelDoInsumo(i) !== "embalagem");
  // Já usada nas fichas: dá para trocar g por kg, não g por unidade.
  const unidades = gravada ? UNIDADES.filter((u) => dimensao(u.valor) === dimensao(gravada)) : UNIDADES;

  const numero = (t: string) => {
    const l = lerNumeroBR(t);
    return l.ok && l.valor > 0 ? l.valor : null;
  };
  const itens = linhas.map((l) => ({ insumo_id: l.id, quantidade: numero(l.texto) ?? 0, unidade: unidadeBaseDe(porId.get(l.id)!.unidade_medida) }));
  const { custo, problema } = custoDaReceita(itens, porId);
  const total = numero(rende);
  const base = unidadeBaseDe(unidade);
  const totalBase = total === null ? null : unidade === "kg" || unidade === "L" ? total * 1000 : total;
  const pesado = itens.filter((i) => i.unidade !== "un").reduce((a, i) => a + i.quantidade, 0);
  // Água não se paga e costuma ficar fora da lista; por isso a folga para cima é larga.
  const estranho = !problema && totalBase !== null && base !== "un" && pesado > 0 && (totalBase > pesado * 3 || totalBase < pesado * 0.25);

  function trocar(id: string, texto: string) {
    setLinhas((ls) => ls.map((l) => (l.id === id ? { ...l, texto } : l)));
    limpar(id);
  }
  function limpar(campo: string) {
    setErro(null);
    setFalhas((f) => Object.fromEntries(Object.entries(f).filter(([k]) => k !== campo)));
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const f: Record<string, Falha> = {};
    const ler = (campo: string, texto: string, vazio: string) => {
      const l = lerNumeroBR(texto);
      if (!l.ok) f[campo] = l.motivo === "vazio" ? falhaTexto(vazio) : l;
      else if (l.valor <= 0) f[campo] = falhaTexto("Precisa ser maior que zero.");
    };
    if (!nome.trim()) f.nome = falhaTexto("Dê um nome à receita.");
    for (const l of linhas) ler(l.id, l.texto, "Quanto vai?");
    ler("rende", rende, "Pese ou conte tudo no fim e escreva aqui.");
    setFalhas(f);
    if (linhas.length === 0) return setErro("Coloque pelo menos um ingrediente.");
    if (Object.keys(f).length > 0) return setErro("Confira os campos marcados.");
    if (problema) return setErro(PROBLEMA[problema]);
    const final = converter(total, unidade, gravada ?? unidade);
    if (!final.ok) return setErro(final.mensagem);

    // O tipo vem do nome; sem isso, do ingrediente que mais pesa no custo ("Blend" é carne).
    const maior = [...itens].sort((a, b) => b.quantidade * custoUnitarioBase(porId.get(b.insumo_id)!) - a.quantidade * custoUnitarioBase(porId.get(a.insumo_id)!))[0];
    const doMaior = porId.get(maior.insumo_id)!;
    const categoria = categoriaPeloNome(nome, v.nicho) ?? categoriaSalva(doMaior.categoria) ?? categoriaPeloNome(doMaior.nome, v.nicho);

    setSalvando(true);
    const { error } = await supabase.rpc("salvar_receita", {
      p_id: original?.id ?? null,
      p_restaurante_id: restauranteId,
      p_nome: nome.trim(),
      p_rende: final.valor,
      p_unidade: gravada ?? unidade,
      p_categoria: categoria === "embalagem" ? "outro" : categoria ?? "outro",
      p_itens: itens,
    });
    setSalvando(false);
    if (error) {
      console.error("[receita] salvar:", error);
      return setErro(
        error.hint === "receita_dentro_de_receita"
          ? "Este ingrediente já está dentro de outra receita, e uma receita não entra em outra."
          : error.hint === "itens_mudaram"
            ? "Um ingrediente mudou enquanto você editava. Nada foi salvo. Recarregue a página e confira."
            : traduzErroBanco(error, "salvar a receita")
      );
    }
    await onSalvo(virando ? `${nome.trim()} agora é receita sua.` : "Receita salva.");
  }

  return (
    <Card className="mt-3 border-brand/40">
      <h3 className="text-sm font-bold text-ink">{virando ? `Fazer ${original.nome} na loja` : original ? "Editando receita" : "Nova receita"}</h3>
      {virando && (
        <p className="mt-1 text-xs text-muted">O preço de compra sai e entra o custo da receita. Onde você já usa, continua ligado, com a mesma quantidade.</p>
      )}
      <form onSubmit={salvar} noValidate className="mt-3 space-y-4">
        <label className="block">
          <Rotulo>Nome</Rotulo>
          <Input
            value={nome}
            maxLength={60}
            onChange={(e) => {
              setNome(e.target.value);
              limpar("nome");
            }}
            placeholder={`Ex: ${v.exemploReceita}`}
          />
          <AvisoNumero falha={falhas.nome ?? null} />
        </label>

        <div>
          <p className="text-sm font-medium text-ink">O que vai</p>
          <p className="text-xs text-muted">Na receita inteira, não em cada {v.copo}. Água não precisa.</p>
          <ul className="mt-2 divide-y divide-line">
            {linhas.map((l) => {
              const i = porId.get(l.id)!;
              const q = numero(l.texto);
              return (
                <li key={l.id} className="py-2">
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-ink">{i.nome}</span>
                      {q !== null && <span className="block text-xs text-muted">{brl(q * custoUnitarioBase(i))}</span>}
                    </span>
                    <Input aria-label={`Quanto vai de ${i.nome}`} inputMode="decimal" className="w-24 text-right" value={l.texto} onChange={(e) => trocar(l.id, e.target.value)} />
                    <span className="w-6 text-xs text-muted">{unidadeBaseDe(i.unidade_medida)}</span>
                    <button
                      type="button"
                      aria-label={`Tirar ${i.nome}`}
                      onClick={() => {
                        setLinhas((ls) => ls.filter((x) => x.id !== l.id));
                        limpar(l.id);
                      }}
                      className="rounded-lg p-1.5 text-muted hover:text-loss"
                    >
                      <X size={15} />
                    </button>
                  </div>
                  <AvisoNumero falha={falhas[l.id] ?? null} onEscolher={(x) => trocar(l.id, numeroParaCampo(x))} />
                </li>
              );
            })}
          </ul>
          <Select
            aria-label="Colocar um ingrediente"
            className="mt-2"
            value=""
            onChange={(e) => {
              if (e.target.value) setLinhas((ls) => [...ls, { id: e.target.value, texto: "" }]);
              setErro(null);
            }}
          >
            <option value="">{disponiveis.length > 0 ? "+ Colocar um ingrediente…" : "Cadastre os ingredientes na lista acima"}</option>
            {disponiveis.map((i) => (
              <option key={i.id} value={i.id}>
                {i.nome}
              </option>
            ))}
          </Select>
        </div>

        <div role="group" aria-labelledby="rende">
          <span id="rende">
            <Rotulo ajuda="Pronta, depois de misturar e cozinhar">Quanto rende?</Rotulo>
          </span>
          <div className="flex gap-2">
            <Input
              aria-label="Quanto rende"
              inputMode="decimal"
              className="w-28"
              value={rende}
              onChange={(e) => {
                setRende(e.target.value);
                limpar("rende");
              }}
              placeholder={base === "un" ? "Ex: 10" : "Ex: 1200"}
            />
            <Select aria-label="Medida do rendimento" className="w-auto" value={unidade} onChange={(e) => setUnidade(e.target.value as UnidadeMedida)}>
              {unidades.map((u) => (
                <option key={u.valor} value={u.valor}>
                  {u.nome}
                </option>
              ))}
            </Select>
          </div>
          <AvisoNumero
            falha={falhas.rende ?? null}
            onEscolher={(x) => {
              setRende(numeroParaCampo(x));
              limpar("rende");
            }}
          />
        </div>

        {!problema && totalBase !== null && (
          <p className="rounded-lg bg-surface px-3 py-2 text-sm text-ink ring-1 ring-line">
            A receita custa <strong>{brl(custo)}</strong>. Sai a{" "}
            <strong className="text-brand-deep">{brl(custoPor100(custo / totalBase, base))}</strong> {base === "un" ? "cada unidade" : `por 100 ${base}`}.
          </p>
        )}
        {estranho && (
          <p className="rounded-lg bg-warn-soft px-3 py-2 text-xs text-ink">
            Entram {textoNumero(Math.round(pesado))} g/ml e você disse que rende {textoNumero(Math.round(totalBase))}. Confira se não trocou g por kg.
          </p>
        )}
        {erro && (
          <p className="text-sm font-medium text-loss" role="alert">
            {erro}
          </p>
        )}
        <div className="flex gap-2">
          <Botao type="submit" disabled={salvando}>
            {salvando ? "Salvando…" : "Salvar receita"}
          </Botao>
          <Botao type="button" variante="secundario" disabled={salvando} onClick={onCancelar}>
            Cancelar
          </Botao>
        </div>
      </form>
    </Card>
  );
}
