"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BookOpen, Clock, Download, FileText } from "lucide-react";
import { MATERIAIS, type Material } from "@/lib/materiais";
import { useApp, useVocab } from "@/components/AppContext";
import { dataBR } from "@/lib/format";
import { PageTitulo, Card } from "@/components/ui";

/**
 * "Seus bônus" — o material que vem junto com a calculadora.
 *
 * A tela explica o que é cada material e entrega o PDF. Quem decide se o
 * arquivo sai é o servidor (/api/materiais/<slug>), não esta tela.
 */

interface Situacao {
  disponivel: boolean;
  tamanho: number;
}

function mb(bytes: number): string {
  if (!bytes) return "";
  return `${(bytes / 1_048_576).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
}

export default function BonusPage() {
  const { restaurante } = useApp();
  const { v, t } = useVocab();
  const [situacao, setSituacao] = useState<Map<string, Situacao> | null>(null);
  const [liberado, setLiberado] = useState(true);

  useEffect(() => {
    void (async () => {
      try {
        const r = await fetch("/api/materiais");
        const d = (await r.json()) as { liberado?: boolean; materiais?: ({ slug: string } & Situacao)[] };
        setLiberado(d.liberado !== false);
        setSituacao(new Map((d.materiais ?? []).map((m) => [m.slug, m])));
      } catch {
        setSituacao(new Map());
      }
    })();
  }, []);

  const guia = MATERIAIS.filter((m) => m.origem === "guia");
  const ebooks = MATERIAIS.filter((m) => m.origem === "casal");

  return (
    <>
      <PageTitulo
        titulo="Seus bônus"
        subtitulo="O material que vem junto com a calculadora. É seu: baixe, guarde e consulte quando quiser."
      />

      {!liberado && (
        <div className="mb-6 rounded-2xl border border-warn/30 bg-warn-soft p-4 text-sm text-ink">
          <p className="font-bold">Os bônus liberam no 1º pagamento</p>
          <p className="mt-1 text-muted">
            Durante o teste grátis a calculadora é toda sua. Os PDFs abaixo ficam disponíveis assim que a
            1ª mensalidade for paga
            {restaurante?.assinatura_status === "teste" && restaurante.teste_ate
              ? ` — em ${dataBR(restaurante.teste_ate)}, quando o teste termina`
              : ""}
            .
          </p>
        </div>
      )}

      <Card className="mb-6">
        <h2 className="text-sm font-bold text-ink">Como funciona esta aba</h2>
        <ul className="mt-2 space-y-1.5 text-sm leading-relaxed text-muted">
          <li>
            Cada material é um <strong className="text-ink">PDF</strong>. Toque em{" "}
            <strong className="text-ink">Baixar</strong> e ele vai para o seu celular ou
            computador.
          </li>
          <li>Depois de baixado, abre em qualquer leitor de PDF, mesmo sem internet.</li>
          <li>Pode baixar de novo quantas vezes precisar — o acesso é seu para sempre.</li>
        </ul>
      </Card>

      <Secao
        titulo="Guia de boas práticas do iFood"
        apoio="Para a sua loja ser encontrada e bem avaliada dentro do app."
        itens={guia}
        situacao={situacao}
      />

      <Secao
        titulo="E-books do Casal do Açaí"
        apoio={`Os bastidores da operação do Casal do Açaí, em quatro e-books curtos.${v.nicho === "acaiteria" ? "" : " Os exemplos são de açaí."}`}
        itens={ebooks}
        situacao={situacao}
      />

      <div className="mt-6 rounded-2xl bg-brand-deep p-5 text-sm leading-relaxed text-white">
        <p className="font-semibold">Por onde começar</p>
        <p className="mt-1 text-white/80">
          {v.nicho === "acaiteria" ? (
            <>
              Comece por <strong className="text-accent">A montagem</strong>: a tabela mestre de
              gramaturas dela é exatamente o que você cadastra em{" "}
              <Link href="/fichas" className="font-semibold text-accent underline">
                {t("O que vai em cada {copo}")}
              </Link>
              .
            </>
          ) : (
            <>
              Comece pelo <strong className="text-accent">Guia de boas práticas do iFood</strong>. Dos e-books, Operação
              de pico e Estoque e fornecedor são os que mais servem para qualquer cozinha.
            </>
          )}
        </p>
      </div>
    </>
  );
}

function Secao({
  titulo,
  apoio,
  itens,
  situacao,
}: {
  titulo: string;
  apoio: string;
  itens: Material[];
  situacao: Map<string, Situacao> | null;
}) {
  return (
    <section className="mb-6">
      <h2 className="text-xs font-bold uppercase tracking-wide text-brand">{titulo}</h2>
      <p className="mb-3 text-xs text-muted">{apoio}</p>
      <div className="space-y-3">
        {itens.map((m) => (
          <CartaoMaterial key={m.slug} m={m} s={situacao?.get(m.slug)} carregando={situacao === null} />
        ))}
      </div>
    </section>
  );
}

function CartaoMaterial({
  m,
  s,
  carregando,
}: {
  m: Material;
  s: Situacao | undefined;
  carregando: boolean;
}) {
  const [baixando, setBaixando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const disponivel = Boolean(s?.disponivel);

  async function baixar() {
    setErro(null);
    setBaixando(true);
    try {
      const r = await fetch(`/api/materiais/${m.slug}?link=1`);
      const d = (await r.json().catch(() => ({}))) as { url?: string; erro?: string };
      if (!r.ok || !d.url) {
        setErro(d.erro ?? "Não foi possível baixar agora. Tente de novo.");
        return;
      }
      // O link vem com "baixar como anexo": navegar até ele baixa o arquivo
      // sem tirar a pessoa desta tela.
      window.location.href = d.url;
    } catch {
      setErro("Sem conexão. Confira sua internet.");
    } finally {
      setBaixando(false);
    }
  }

  const Icone = m.origem === "guia" ? FileText : BookOpen;

  return (
    <Card className="!p-4">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
          <Icone size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-bold text-ink">{m.titulo}</p>
          <p className="mt-0.5 text-sm leading-relaxed text-muted">{m.descricao}</p>

          <div className="mt-3 flex flex-wrap items-center gap-3">
            {carregando ? (
              <span className="text-xs text-muted">Verificando…</span>
            ) : disponivel ? (
              <>
                <button
                  onClick={() => void baixar()}
                  disabled={baixando}
                  className="flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-vivid disabled:opacity-60"
                >
                  <Download size={15} /> {baixando ? "Preparando…" : "Baixar PDF"}
                </button>
                {s?.tamanho ? <span className="text-xs text-muted">{mb(s.tamanho)}</span> : null}
              </>
            ) : (
              <span className="flex items-center gap-1.5 rounded-full bg-surface px-3 py-1 text-xs font-medium text-muted ring-1 ring-line">
                <Clock size={13} /> Em breve
              </span>
            )}
          </div>
          {erro && <p className="mt-2 text-sm font-medium text-loss">{erro}</p>}
        </div>
      </div>
    </Card>
  );
}
