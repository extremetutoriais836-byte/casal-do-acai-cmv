"use client";

import { useState } from "react";
import { TriangleAlert } from "lucide-react";
import { AvisoNumero } from "@/components/AvisoNumero";
import { Ajuda } from "@/components/Ajuda";
import { useVocab } from "@/components/AppContext";
import { Botao, Card, Input } from "@/components/ui";
import { noCanal, type CanalId } from "@/lib/canais";
import { divisaoDoPreco, type ResultadoCopo } from "@/lib/calculo";
import { brl } from "@/lib/format";
import { lerNumeroBR, numeroParaCampo, type LeituraNumero } from "@/lib/numero";

const OPCOES = [3, 4, 5];

/** "Quantos reais você quer que sobrem em cada copo vendido?" */
export function LucroPorCopo({
  valor,
  exemplo,
  canal,
  onSalvar,
}: {
  valor: number;
  /** Copo em destaque, para mostrar para onde vai cada real. null = sem preço agora. */
  exemplo: ResultadoCopo | null;
  canal: CanalId;
  onSalvar: (v: number) => Promise<void> | void;
}) {
  const { t } = useVocab();
  const daLista = OPCOES.includes(valor);
  const [outro, setOutro] = useState(!daLista);
  const [texto, setTexto] = useState(() => (daLista ? "" : numeroParaCampo(valor)));
  const [falha, setFalha] = useState<Extract<LeituraNumero, { ok: false }> | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function gravar(v: number) {
    setFalha(null);
    if (Math.abs(v - valor) < 0.005) return;
    setSalvando(true);
    await onSalvar(v);
    setSalvando(false);
  }

  function salvarTexto() {
    if (!texto.trim()) return;
    const l = lerNumeroBR(texto);
    if (!l.ok) return setFalha(l);
    void gravar(l.valor);
  }

  const d = exemplo ? divisaoDoPreco(exemplo) : null;

  return (
    <Card tour="meta-copo">
      <h2 className="text-sm font-semibold text-ink">
        {t("Quantos reais você quer que sobrem em cada {copo} {vendido|vendida}?")}
        <Ajuda sobre="lucro" />
      </h2>
      <div className="mt-3 flex flex-wrap items-center gap-2" role="radiogroup" aria-label={t("Quanto sobra por {copo}")}>
        {OPCOES.map((v) => (
          <Opcao
            key={v}
            ativo={!outro && valor === v}
            disabled={salvando}
            onClick={() => {
              setOutro(false);
              setTexto("");
              void gravar(v);
            }}
          >
            R$ {v}
          </Opcao>
        ))}
        <Opcao ativo={outro} disabled={salvando} onClick={() => setOutro(true)}>
          Outro valor
        </Opcao>
        {outro && (
          <span className="flex items-center gap-1">
            <span className="text-sm font-semibold text-muted">R$</span>
            <Input
              aria-label="Outro valor, em reais"
              inputMode="decimal"
              className="w-24 font-semibold"
              value={texto}
              disabled={salvando}
              placeholder="Ex: 6,50"
              onChange={(e) => {
                setTexto(e.target.value);
                setFalha(null);
              }}
              onBlur={salvarTexto}
              onKeyDown={(e) => {
                if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              }}
            />
          </span>
        )}
      </div>
      <AvisoNumero
        falha={falha}
        onEscolher={(v) => {
          setTexto(numeroParaCampo(v));
          void gravar(v);
        }}
      />

      {exemplo && d && (
        <div className="mt-4 border-t border-line pt-3">
          <p className="text-xs text-muted">
            De cada <strong className="text-ink">{brl(exemplo.precoSugerido)}</strong> {t("d{o|a}")} {exemplo.nome.toLowerCase()} {noCanal(canal)}:
          </p>
          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm sm:grid-cols-4">
            <Parte rotulo={t("paga {o|a} {copo}")} valor={d.copo} />
            {d.loja > 0 && <Parte rotulo="paga a loja" valor={d.loja} />}
            {d.app > 0 && <Parte rotulo={canal === "balcao" ? "maquininha" : `vai para ${noCanal(canal).slice(1)}`} valor={d.app} />}
            <Parte rotulo="sobra para você" valor={d.voce} destaque />
          </dl>
        </div>
      )}
    </Card>
  );
}

function Opcao({ ativo, children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { ativo: boolean }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={ativo}
      {...props}
      className={`rounded-full px-4 py-2 text-sm font-bold transition-colors disabled:opacity-60 ${
        ativo ? "bg-brand text-white" : "bg-card text-ink ring-1 ring-line hover:ring-brand/40"
      }`}
    >
      {children}
    </button>
  );
}

function Parte({ rotulo, valor, destaque = false }: { rotulo: string; valor: number; destaque?: boolean }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-xs text-muted">{rotulo}</dt>
      <dd className={`font-bold tabular-nums ${destaque ? "text-profit" : "text-ink"}`}>{brl(valor)}</dd>
    </div>
  );
}

/** No lugar do preço, quando o lucro pedido passa de 2× o custo do copo. */
export function PerguntaLucro({
  r,
  onSim,
  onMudar,
}: {
  r: ResultadoCopo;
  onSim: () => Promise<void>;
  onMudar: () => void;
}) {
  const { t } = useVocab();
  const [salvando, setSalvando] = useState(false);
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-warn/30 bg-warn-soft p-5">
      <TriangleAlert size={20} className="mt-0.5 shrink-0 text-warn" />
      <div>
        <p className="text-xs uppercase tracking-wide text-muted">{r.nome}</p>
        <p className="mt-1 text-lg font-extrabold text-ink">Você quer que sobrem {brl(r.metaLucro)} {t("em cada {copo}")}?</p>
        <p className="mt-1 text-sm text-ink">
          {t("Est{e|a} {copo}")} custa {brl(r.custoTotal)}. O lucro pedido passa de 2 vezes isso, e o preço sairia muito alto. Se você
          digitou o <strong>preço</strong> {t("d{o|a} {copo}")}, troque pelo que quer que <strong>sobre</strong>.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Botao onClick={onMudar}>Mudar o valor</Botao>
          <Botao
            variante="secundario"
            disabled={salvando}
            onClick={async () => {
              setSalvando(true);
              await onSim();
              setSalvando(false);
            }}
          >
            {salvando ? "Salvando…" : `Sim, quero ${brl(r.metaLucro)}`}
          </Botao>
        </div>
      </div>
    </div>
  );
}
