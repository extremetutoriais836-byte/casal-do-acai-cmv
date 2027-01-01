"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, Pencil, Plus, Star } from "lucide-react";
import { AcoesPrecos } from "@/components/AcoesPrecos";
import { useVocab } from "@/components/AppContext";
import { DesenhoItem } from "@/components/DesenhoCopo";
import { MetaDoCopo } from "@/components/MetaDoCopo";
import { PiorCaso, PrecoPorCanal } from "@/components/PrecoPorCanal";
import { CampoBusca, Chip, normalizar } from "@/components/ui";
import { contaDaVenda, contaDoCusto, textoAdicionais, type LinhaItem, type ParteDoPreco, type ResultadoCopo } from "@/lib/calculo";
import { noCanal, tituloCanal, type Canal, type CanalId } from "@/lib/canais";
import type { CardapioVisual as Dados, ItemCardapio } from "@/lib/cardapioVisual";
import { brl, num, pct } from "@/lib/format";
import { textoNumero } from "@/lib/numero";
import type { PrecosDoCanal } from "@/lib/precos";
import { TEXTO_PENDENCIA } from "@/lib/progresso";

/** Acima disto, os que faltam e não têm nome viram um cartão só. */
const MAX_VAGAS = 4;

/** "Seu cardápio": um cartão por item, com o preço em cada lugar e a ficha técnica dentro. */
export function CardapioVisual({
  dados,
  canais,
  paraLevar,
  nomeLoja,
  destaqueId,
  metaDaLoja,
  abrirId,
  onDestacar,
  onMeta,
}: {
  dados: Dados;
  /** Só os lugares ligados, o principal primeiro. */
  canais: Canal[];
  paraLevar: PrecosDoCanal[];
  nomeLoja: string;
  destaqueId: string | null;
  metaDaLoja: number;
  /** Item que já chega aberto (link "Ver a conta" de outra tela). */
  abrirId: string | null;
  onDestacar: (fichaId: string) => void;
  onMeta: (fichaId: string, valor: number | null) => Promise<void>;
}) {
  const { itens, certos, total, planejados, semNome, proximo } = dados;
  const [filtro, setFiltro] = useState<CanalId | null>(null);
  const [aberto, setAberto] = useState<string | null>(abrirId);
  const [busca, setBusca] = useState("");
  const secao = useRef<HTMLElement>(null);

  // Quem vem de /ficha-tecnica ou de "Ver a conta" cai direto aqui. A tela
  // carrega depois da navegação, então o #cardapio do endereço é seguido à mão.
  useEffect(() => {
    if (window.location.hash !== "#cardapio") return;
    const alvo = abrirId ? document.getElementById(`item-${abrirId}`) : secao.current;
    (alvo ?? secao.current)?.scrollIntoView({ block: "start" });
  }, [abrirId]);

  const ativo = canais.some((c) => c.id === filtro) ? filtro : null;
  const q = normalizar(busca);
  const visiveis = q ? itens.filter((i) => normalizar(i.ficha.nome_prato).includes(q)) : itens;
  const vagas = semNome <= MAX_VAGAS ? semNome : 1;

  return (
    <section ref={secao} id="cardapio" className="scroll-mt-4">
      <div className="rounded-2xl border border-line bg-card p-5">
        <h2 className="text-lg font-extrabold text-brand-deep">Seu cardápio</h2>
        <p className="mt-1 text-sm text-ink">
          <strong>
            {certos} de {total}
          </strong>{" "}
          {total === 1 ? "item" : "itens"} com preço certo
        </p>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-line">
          <div className="h-full rounded-full bg-profit transition-all" style={{ width: `${(certos / Math.max(1, total)) * 100}%` }} />
        </div>
        {proximo && (
          <Link
            href={proximo.href}
            className="mt-4 block rounded-lg bg-brand px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-brand-vivid"
          >
            {proximo.texto}
          </Link>
        )}
        <AcoesPrecos canais={paraLevar} nomeLoja={nomeLoja} />
      </div>

      {canais.length > 1 && (
        <div className="-mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label="Ver preços de">
          <Chip ativo={ativo === null} aria-pressed={ativo === null} onClick={() => setFiltro(null)}>
            Todos
          </Chip>
          {canais.map((c) => (
            <Chip key={c.id} ativo={ativo === c.id} aria-pressed={ativo === c.id} onClick={() => setFiltro(c.id)}>
              {tituloCanal(c.id)}
            </Chip>
          ))}
        </div>
      )}

      <div className="mt-3">
        <CampoBusca valor={busca} onChange={setBusca} placeholder="Buscar item…" total={itens.length} mostrando={visiveis.length} aPartirDe={10} />
      </div>

      <ul className="grid items-start gap-3 sm:grid-cols-2">
        {visiveis.map((i) => (
          <Item
            key={i.ficha.id}
            i={i}
            filtro={ativo}
            aberto={aberto === i.ficha.id}
            destaque={destaqueId === i.ficha.id}
            metaDaLoja={metaDaLoja}
            onAbrir={() => setAberto((a) => (a === i.ficha.id ? null : i.ficha.id))}
            onDestacar={() => onDestacar(i.ficha.id)}
            onMeta={(v) => onMeta(i.ficha.id, v)}
          />
        ))}
        {!q &&
          planejados.map((p) => (
            <li key={p.id}>
              <Falta nome={p.nome} />
            </li>
          ))}
        {!q &&
          Array.from({ length: vagas }, (_, k) => (
            <li key={`vaga-${k}`}>
              <Falta nome={semNome > MAX_VAGAS ? `Mais ${semNome} itens` : "Item sem nome"} />
            </li>
          ))}
      </ul>
      {q && visiveis.length === 0 && <p className="text-center text-sm text-muted">Nenhum item com “{busca}”.</p>}
    </section>
  );
}

function Falta({ nome }: { nome: string }) {
  return (
    <Link href="/fichas" className="flex items-center gap-3 rounded-2xl border border-dashed border-line p-4 hover:bg-line/30">
      <DesenhoItem ml={null} apagado />
      <span className="min-w-0">
        <span className="block break-words text-sm font-semibold text-muted">{nome}</span>
        <span className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-brand">
          <Plus size={13} /> Falta montar
        </span>
      </span>
    </Link>
  );
}

function Item({
  i,
  filtro,
  aberto,
  destaque,
  metaDaLoja,
  onAbrir,
  onDestacar,
  onMeta,
}: {
  i: ItemCardapio;
  filtro: CanalId | null;
  aberto: boolean;
  destaque: boolean;
  metaDaLoja: number;
  onAbrir: () => void;
  onDestacar: () => void;
  onMeta: (v: number | null) => Promise<void>;
}) {
  const { ficha, r, estado, motivo } = i;
  const { t } = useVocab();
  const [mudandoMeta, setMudandoMeta] = useState(false);
  const precos = filtro ? i.precos.filter((p) => p.canal.id === filtro) : i.precos;
  const semPreco = estado === "incompleto" || estado === "lucro";
  const vazio = motivo === "vazio";

  return (
    <li
      id={`item-${ficha.id}`}
      className={`scroll-mt-4 rounded-2xl border bg-card ${semPreco ? "border-warn/40" : "border-line"} ${aberto ? "sm:col-span-2" : ""}`}
    >
      <div className="p-4">
        <div className="flex items-start gap-3">
          <DesenhoItem ml={i.tamanhoMl} apagado={vazio} />
          <div className="min-w-0 flex-1">
            <h3 className="flex items-start gap-1.5 text-sm font-bold leading-snug text-brand-deep">
              <span className="min-w-0 break-words">{ficha.nome_prato}</span>
              {estado === "certo" && <Check size={15} className="mt-0.5 shrink-0 text-profit" aria-label="Preço certo" />}
            </h3>
            {estado !== "incompleto" && (
              <p className="mt-0.5 text-xs text-muted">
                custa <strong className="text-ink">{brl(r.custoCopo)}</strong>
                {r.metaPropria && <> · lucro só {t("d{ele|ela}")}: {brl(r.metaLucro)}</>}
              </p>
            )}
            <Aviso i={i} onDestacar={onDestacar} />
          </div>
        </div>

        {!semPreco && <PrecoPorCanal precos={precos} className="mt-3" />}
        {!semPreco && <PiorCaso precos={precos} className="mt-2" />}

        {!vazio && (
          <button
            type="button"
            onClick={onAbrir}
            aria-expanded={aberto}
            className="mt-3 flex items-center gap-1 text-sm font-semibold text-brand hover:text-brand-vivid"
          >
            {aberto ? "Fechar ficha técnica" : "Ver ficha técnica"}
            <ChevronDown size={16} className={`transition-transform ${aberto ? "rotate-180" : ""}`} />
          </button>
        )}
      </div>

      {aberto && !vazio && (
        <div className="border-t border-line bg-surface/60 p-4">
          <div className="grid gap-6 sm:grid-cols-2">
            <Custo r={r} incompleto={estado === "incompleto"} />
            {!semPreco && <Venda key={filtro ?? "todos"} i={i} filtro={filtro} />}
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link href={`/fichas?copo=${ficha.id}`} className={ACAO}>
              <Pencil size={14} /> Editar este item
            </Link>
            {estado !== "incompleto" && (
              <button type="button" onClick={() => setMudandoMeta((v) => !v)} aria-expanded={mudandoMeta} className={ACAO}>
                {t("Mudar o lucro só d{ele|ela}")}
              </button>
            )}
            {!destaque && estado !== "incompleto" && (
              <button type="button" onClick={onDestacar} className={ACAO}>
                <Star size={14} /> Pôr em destaque
              </button>
            )}
          </div>
          {mudandoMeta && (
            <MetaDoCopo
              key={r.metaLucro}
              r={r}
              metaDaLoja={metaDaLoja}
              onSalvar={async (v) => {
                await onMeta(v);
                setMudandoMeta(false);
              }}
              onCancelar={() => setMudandoMeta(false)}
            />
          )}
        </div>
      )}
    </li>
  );
}

const ACAO =
  "flex items-center gap-1.5 rounded-lg bg-card px-3 py-2 text-sm font-semibold text-brand-deep ring-1 ring-line hover:bg-line/40";

function Aviso({ i, onDestacar }: { i: ItemCardapio; onDestacar: () => void }) {
  const chip = "mt-1.5 inline-block rounded-full bg-warn-soft px-2.5 py-1 text-xs font-bold text-warn underline";
  if (i.estado === "incompleto") {
    return (
      <>
        {i.motivo && <p className="mt-0.5 text-xs text-ink">{TEXTO_PENDENCIA[i.motivo]}</p>}
        <Link href={i.motivo === "bloqueio" ? "/insumos" : `/fichas?copo=${i.ficha.id}`} className={chip}>
          confira o cadastro
        </Link>
      </>
    );
  }
  if (i.estado === "lucro") {
    return (
      <button type="button" onClick={onDestacar} className={chip}>
        confira o lucro
      </button>
    );
  }
  if (i.estado === "exemplo") {
    return (
      <Link href="/insumos" className={chip}>
        usa preço de exemplo
      </Link>
    );
  }
  if (i.estado === "revisar") {
    return (
      <Link href="/revisar" className={chip}>
        tem algo para revisar
      </Link>
    );
  }
  return null;
}

/* ================================================================== *
 *  Ficha técnica: o que vai no copo e quanto custa
 * ================================================================== */

function Custo({ r, incompleto }: { r: ResultadoCopo; incompleto: boolean }) {
  const { t } = useVocab();
  const conta = contaDoCusto(r);
  const parte = (v: number) => (r.custoCopo > 0 ? (v / r.custoCopo) * 100 : 0);
  return (
    <div>
      <h4 className="mb-3 text-xs font-bold uppercase tracking-wide text-brand">{t("O que vai n{o|a} {copo}")}</h4>
      <ul className="space-y-2.5">
        {r.itensBase.map((l, k) => (
          <Linha key={l.insumoId} nome={l.nome} detalhe={quantidade(l)} valor={conta.base[k]} pctBarra={parte(l.custo)} sumiu={l.orfao} />
        ))}
        {r.adicionais.length > 0 && (
          <li>
            <details className="group">
              <summary className="cursor-pointer list-none marker:content-none">
                <LinhaDentro
                  nome="Adicionais grátis"
                  detalhe={textoAdicionais(r)}
                  valor={conta.adicionais}
                  pctBarra={parte(r.custoAdicionais)}
                  seta
                />
              </summary>
              <ul className="mt-2 space-y-1.5 border-l-2 border-line pl-3">
                {r.adicionais.map((l) => (
                  <li key={l.insumoId} className={`flex justify-between gap-3 text-xs ${l.contado || r.regraCmv === 2 ? "text-ink" : "text-muted"}`}>
                    <span className="min-w-0 break-words">
                      {l.nome} · {quantidade(l)}
                      {l.contado && <strong className="text-warn"> · {r.regraCmv === 2 ? "quase sempre" : "na conta"}</strong>}
                    </span>
                    <span className="shrink-0 tabular-nums">{brl(l.custo)}</span>
                  </li>
                ))}
              </ul>
            </details>
          </li>
        )}
        {r.folga > 0 && (
          <Linha nome="Folga" detalhe={`${num(r.folgaPct, 0)} % para a mão pesada`} valor={conta.folga} pctBarra={parte(r.folga)} />
        )}
      </ul>
      {r.juntos.some((l) => !l.contado) && (
        <p className="mt-3 text-xs text-muted">
          Meio a meio: conta o sabor mais caro. Os outros são {r.juntos.filter((l) => !l.contado).map((l) => l.nome).join(", ")}.
        </p>
      )}
      <p className="mt-3 flex justify-between border-t border-line pt-2 text-sm font-extrabold text-brand-deep">
        <span>{incompleto ? "Custo até aqui" : t("Custo d{o|a} {copo}")}</span>
        <span className="tabular-nums">{brl(r.custoCopo)}</span>
      </p>
    </div>
  );
}

function quantidade(l: LinhaItem): string {
  return `${num(l.quantidade, l.quantidade % 1 === 0 ? 0 : 2)} ${l.unidadeBase}`;
}

type PropsLinha = { nome: string; detalhe: string; valor: number; pctBarra: number };

function Linha({ sumiu, ...p }: PropsLinha & { sumiu?: boolean }) {
  if (sumiu) return <li className="text-sm text-warn">Um ingrediente saiu da sua lista. Edite o item para trocar.</li>;
  return (
    <li>
      <LinhaDentro {...p} />
    </li>
  );
}

function LinhaDentro({ nome, detalhe, valor, pctBarra, seta = false }: PropsLinha & { seta?: boolean }) {
  return (
    <>
      <span className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 break-words font-medium text-ink">
          {nome}
          {seta && <ChevronDown size={14} className="ml-1 inline text-brand transition-transform group-open:rotate-180" />}
          <span className="block text-[11px] font-normal text-muted">{detalhe}</span>
        </span>
        <span className="shrink-0 font-semibold tabular-nums text-ink">{brl(valor)}</span>
      </span>
      <span className="mt-1 block h-1.5 w-full overflow-hidden rounded-full bg-line">
        <span className="block h-full rounded-full bg-brand/70" style={{ width: `${Math.min(100, pctBarra)}%` }} />
      </span>
    </>
  );
}

/* ================================================================== *
 *  Para onde vai cada venda, num lugar de cada vez
 * ================================================================== */

const CORES: Record<ParteDoPreco["chave"], string> = {
  copo: "bg-brand",
  loja: "bg-brand-light",
  taxa: "bg-loss",
  entrega: "bg-warn",
  sobra: "bg-profit",
};

function Venda({ i, filtro }: { i: ItemCardapio; filtro: CanalId | null }) {
  const { t } = useVocab();
  const comPreco = i.precos.flatMap((p) => (p.r ? [{ id: p.canal.id, r: p.r }] : []));
  const [escolhido, setEscolhido] = useState<CanalId | null>(filtro);
  // Filtro num lugar sem taxa (Keeta): não há venda para dividir.
  if (filtro && !comPreco.some((p) => p.id === filtro)) return null;
  const atual = comPreco.find((p) => p.id === escolhido) ?? comPreco[0];
  if (!atual) return null;
  const { id, r } = atual;
  const nomes: Record<ParteDoPreco["chave"], string> = {
    copo: t("paga {o|a} {copo}"),
    loja: "paga a loja",
    taxa: `${id === "balcao" ? "maquininha" : tituloCanal(id)} (${num(r.taxa, 1)} %)`,
    entrega: "entrega",
    sobra: "sobra para você",
  };
  const partes = contaDaVenda(r);

  return (
    <div>
      <h4 className="mb-3 text-xs font-bold uppercase tracking-wide text-brand">Para onde vai cada venda</h4>
      {!filtro && comPreco.length > 1 && (
        <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Ver a venda em">
          {comPreco.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={p.id === id}
              onClick={() => setEscolhido(p.id)}
              className={`rounded-full px-3 py-1.5 text-xs font-bold ${p.id === id ? "bg-brand text-white" : "bg-card text-ink ring-1 ring-line"}`}
            >
              {tituloCanal(p.id)}
            </button>
          ))}
        </div>
      )}
      <p className="text-sm text-ink">
        <strong className="text-lg tabular-nums text-brand-deep">{brl(r.precoSugerido)}</strong> {noCanal(id)}
        {r.descontoPct > 0 && (
          <span className="block text-xs text-muted">
            É o que o cliente paga: {brl(r.precoTabela)} na tabela, com {textoNumero(r.descontoPct)} % de desconto.
          </span>
        )}
      </p>
      <div className="mt-2 flex h-4 w-full overflow-hidden rounded-full bg-line" aria-hidden="true">
        {partes.map((p) => (
          <span key={p.chave} className={CORES[p.chave]} style={{ width: `${(Math.max(0, p.valor) / r.precoSugerido) * 100}%` }} />
        ))}
      </div>
      <dl className="mt-3 space-y-1.5 text-sm">
        {partes.map((p) => (
          <div key={p.chave} className="flex items-center justify-between gap-3">
            <dt className="flex items-center gap-2 text-muted">
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${CORES[p.chave]}`} /> {nomes[p.chave]}
            </dt>
            <dd className={`font-semibold tabular-nums ${p.chave === "sobra" ? "text-profit" : "text-ink"}`}>{brl(p.valor)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-[11px] text-muted">
        {t("O custo d{o|a} {copo}")} é {pct(r.cmvPct)} do preço. Abaixo de {brl(r.piso)} você paga para vender.
        {r.fixoPorCopo === 0 && <> Sem a conta do aluguel e da luz, que ficam em Minha loja.</>}
      </p>
    </div>
  );
}
