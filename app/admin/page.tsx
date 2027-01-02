"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ShieldCheck, Search, Ban, RotateCcw, Download, MessageCircle } from "lucide-react";
import { Logo } from "@/components/Logo";
import { AdminMateriais } from "@/components/AdminMateriais";
import { AdminFaixas } from "@/components/AdminFaixas";
import { AdminAjuda } from "@/components/AdminAjuda";
import { AJUDAS, idDoVideo, lerConvite, type ConviteGestao } from "@/lib/ajuda";
import { numeroWhatsApp } from "@/lib/lembrete";
import { AdminParados, type LojaParadaAdmin } from "@/components/AdminParados";
import { AdminRecusas } from "@/components/AdminRecusas";
import type { LojaComRecusa } from "@/lib/recusas";
import { AdminPesos } from "@/components/AdminPesos";
import { mesclarPesos, PESOS_MEDIOS_PADRAO, type PesoMedio } from "@/lib/compra";
import { FAIXAS_INSUMO_PADRAO, mesclarFaixas, type FaixaInsumo } from "@/lib/sanidade";
import { Card, Rotulo, Input, Botao, Vazio } from "@/components/ui";
import type { TutorialVideos } from "@/lib/config";
import {
  mesclarTaxas,
  PLATAFORMAS,
  TAXAS_PLATAFORMAS_PADRAO,
  type TaxasPlataformas,
} from "@/lib/plataformas";
import { telefoneParaExibir } from "@/lib/format";
import { DIAS_PARA_SUMIDO, textoUltimaVisita } from "@/lib/visita";

interface RestauranteAdmin {
  id: string;
  nome: string;
  email: string | null;
  telefone: string | null;
  onboarding_ok: boolean;
  bloqueado: boolean;
  acesso: string;
  acesso_ate: string | null;
  assinatura_status: string | null;
  teste_ate: string | null;
  assinatura_valida: boolean;
  created_at: string;
  ultima_visita: string | null;
  /** Dias de calendário desde a última visita (0 = hoje); null = nunca. */
  dias_sem_visita: number | null;
  fichas: number;
  /** Cartões em "Revisar meu cadastro"; null = não deu para contar. */
  alertas: number | null;
}
interface StatusCobranca {
  chaveAsaas: boolean;
  tokenWebhook: boolean;
  ambiente: "sandbox" | "production";
}
interface Contadores {
  total: number;
  ultimos7: number;
  ativos7?: number;
  comFicha: number;
  comTelefone: number;
  concluiramTutorial: number;
  vendas: number;
}

const GRUPOS_VIDEO: { titulo: string; videos: [keyof TutorialVideos, string][] }[] = [
  {
    titulo: "Tour guiado",
    videos: [
      ["boas_vindas", "Boas-vindas"],
      ["passo_1", "Passo 1 — ingredientes"],
      ["passo_2", "Passo 2 — copos"],
      ["passo_3", "Passo 3 — onde vende e gastos"],
      ["passo_4", "Passo 4 — seus preços"],
      ["bonus", "Seus bônus"],
    ],
  },
  { titulo: "No “?” ao lado do campo", videos: Object.values(AJUDAS).map((a) => [a.video, a.onde]) },
];

export default function AdminPage() {
  const [carregando, setCarregando] = useState(true);
  const [negado, setNegado] = useState(false);
  const [restaurantes, setRestaurantes] = useState<RestauranteAdmin[]>([]);
  const [contadores, setContadores] = useState<Contadores | null>(null);
  const [busca, setBusca] = useState("");
  const [ordem, setOrdem] = useState<"cadastro" | "visita" | "alertas">("cadastro");

  const [videos, setVideos] = useState<TutorialVideos>({
    boas_vindas: "",
    passo_1: "",
    passo_2: "",
    passo_3: "",
    passo_4: "",
    bonus: "",
  });
  const [meta, setMeta] = useState("4.00");
  // Taxa de cada app e plano, como texto do campo ("" = não divulgada).
  const [taxasApps, setTaxasApps] = useState<Record<string, string>>(() => paraCampos(TAXAS_PLATAFORMAS_PADRAO));
  const [msg, setMsg] = useState<string | null>(null);
  const [faixas, setFaixas] = useState<FaixaInsumo[]>(FAIXAS_INSUMO_PADRAO);
  const [versaoFaixas, setVersaoFaixas] = useState(0);
  const [pesos, setPesos] = useState<PesoMedio[]>(PESOS_MEDIOS_PADRAO);

  const [statusCobranca, setStatusCobranca] = useState<StatusCobranca | null>(null);
  const [cobrancaAtiva, setCobrancaAtiva] = useState(false);
  const [diasTeste, setDiasTeste] = useState("7");
  const [precoRenovacao, setPrecoRenovacao] = useState("");
  const [parados, setParados] = useState<LojaParadaAdmin[] | null>(null);
  const [recusas, setRecusas] = useState<LojaComRecusa[] | null>(null);
  const [lembretes, setLembretes] = useState(false);
  const [ajuda, setAjuda] = useState<{ numero: string | null; convite: ConviteGestao | null }>({ numero: null, convite: null });
  const [msgCobranca, setMsgCobranca] = useState<string | null>(null);

  async function carregar() {
    const res = await fetch("/api/admin");
    if (res.status === 403) {
      setNegado(true);
      setCarregando(false);
      return;
    }
    const data = await res.json();
    setRestaurantes(data.restaurantes ?? []);
    setContadores(data.contadores ?? null);
    setStatusCobranca(data.cobranca ?? null);
    setParados(data.parados ?? null);
    setRecusas(data.recusas ?? null);

    const cfgRes = await fetch("/api/admin/config");
    if (cfgRes.ok) {
      const { config } = await cfgRes.json();
      const map = new Map<string, unknown>(
        (config as { chave: string; valor: unknown }[]).map((c) => [c.chave, c.valor])
      );
      const tv = map.get("tutorial_videos") as TutorialVideos | undefined;
      if (tv) setVideos({ ...tv });
      setTaxasApps(paraCampos(mesclarTaxas(map.get("taxas_plataformas"))));
      setFaixas(mesclarFaixas(map.get("faixas_insumo")));
      setPesos(mesclarPesos(map.get("pesos_medios")));
      setVersaoFaixas((v) => v + 1);
      const ml = map.get("meta_lucro_padrao");
      if (ml != null) setMeta(String(ml));
      setCobrancaAtiva(map.get("cobranca_ativa") === true);
      setLembretes(map.get("lembretes_ativos") === true);
      const fone = map.get("whatsapp_ajuda");
      setAjuda({ numero: typeof fone === "string" ? numeroWhatsApp(fone) : null, convite: lerConvite(map.get("convite_gestao")) });
      const dt = map.get("dias_teste");
      const p2 = map.get("preco_renovacao");
      setDiasTeste(dt != null ? String(dt) : "7");
      setPrecoRenovacao(p2 != null ? String(p2).replace(".", ",") : "");
    }
    setCarregando(false);
  }

  useEffect(() => {
    void (async () => {
      await carregar();
    })();
  }, []);

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const lista = !q
      ? restaurantes
      : restaurantes.filter(
          (r) =>
            r.nome.toLowerCase().includes(q) ||
            (r.email ?? "").toLowerCase().includes(q) ||
            (r.telefone ?? "").includes(q.replace(/\D/g, ""))
        );
    if (ordem === "cadastro") return lista;
    if (ordem === "alertas") return [...lista].sort((a, b) => (b.alertas ?? 0) - (a.alertas ?? 0));
    // Mais recente primeiro; quem nunca visitou vai para o fim.
    return [...lista].sort(
      (a, b) => (b.ultima_visita ?? "").localeCompare(a.ultima_visita ?? "")
    );
  }, [restaurantes, busca, ordem]);

  async function salvarConfig(chave: string, valor: unknown) {
    setMsg(null);
    const res = await fetch("/api/admin/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chave, valor }),
    });
    setMsg(res.ok ? "Configuração salva." : "Falha ao salvar.");
    return res.ok;
  }

  /**
   * Exporta a lista visível (respeita a busca) em CSV.
   * O telefone sai como texto puro com DDI (5511...), pronto para importar
   * em ferramenta de disparo. O prefixo ="..." evita o Excel comer o zero
   * e transformar o número em notação científica.
   */
  function exportarCsv() {
    const linhas = [
      ["nome", "email", "telefone", "whatsapp", "cadastro", "ultima_visita", "fichas", "alertas", "tutorial", "bloqueado"],
      ...filtrados.map((r) => [
        r.nome,
        r.email ?? "",
        r.telefone ? `="${r.telefone}"` : "",
        r.telefone ? `https://wa.me/${r.telefone}` : "",
        formatarData(r.created_at),
        r.ultima_visita ? formatarDataHora(r.ultima_visita) : "nunca",
        String(r.fichas),
        r.alertas === null ? "" : String(r.alertas),
        r.onboarding_ok ? "sim" : "nao",
        r.bloqueado ? "sim" : "nao",
      ]),
    ];
    const csv = linhas
      .map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";"))
      .join("\r\n");
    // BOM: faz o Excel abrir os acentos corretamente.
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "cadastros-casal-do-acai.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function gravarCobranca(ativa: boolean) {
    setMsgCobranca(null);
    const num = (v: string) => Number(v.replace(/\./g, "").replace(",", "."));
    const dias = Number(diasTeste);
    const p2 = num(precoRenovacao);
    if (!(p2 > 0)) {
      setMsgCobranca("Defina a mensalidade, maior que zero.");
      return;
    }
    if (!Number.isInteger(dias) || dias < 0 || dias > 30) {
      setMsgCobranca("Dias grátis: um número inteiro de 0 a 30.");
      return;
    }
    const gravar = (chave: string, valor: unknown) =>
      fetch("/api/admin/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chave, valor }),
      });
    const rs = await Promise.all([
      gravar("dias_teste", dias),
      gravar("preco_renovacao", p2),
      gravar("cobranca_ativa", ativa),
    ]);
    if (rs.every((r) => r.ok)) {
      setCobrancaAtiva(ativa);
      setMsgCobranca(
        ativa
          ? "Cobrança ligada. Contas novas cadastram o cartão para entrar."
          : "Salvo. A cobrança está desligada."
      );
    } else {
      setMsgCobranca("Falha ao salvar.");
    }
  }

  async function maisUmMes(r: RestauranteAdmin) {
    await fetch("/api/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restauranteId: r.id, maisUmMes: true }),
    });
    await carregar();
  }

  async function mudarAcesso(r: RestauranteAdmin) {
    const novo = r.acesso === "liberado" ? "pendente" : "liberado";
    setRestaurantes((prev) => prev.map((x) => (x.id === r.id ? { ...x, acesso: novo } : x)));
    await fetch("/api/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restauranteId: r.id, acesso: novo }),
    });
  }

  async function toggleBloqueio(r: RestauranteAdmin) {
    setRestaurantes((prev) =>
      prev.map((x) => (x.id === r.id ? { ...x, bloqueado: !x.bloqueado } : x))
    );
    await fetch("/api/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restauranteId: r.id, bloqueado: !r.bloqueado }),
    });
  }

  if (carregando) {
    return <div className="flex min-h-screen items-center justify-center text-muted">Carregando…</div>;
  }

  if (negado) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
        <ShieldCheck size={40} className="text-muted" />
        <h1 className="text-xl font-bold text-brand-deep">Acesso restrito</h1>
        <p className="max-w-sm text-sm text-muted">
          Esta área é só para administradores. Se você deveria ter acesso, confira se seu e-mail
          está em <code>ADMIN_EMAILS</code>.
        </p>
        <Link href="/dashboard" className="text-sm font-semibold text-brand hover:text-brand-vivid">
          Voltar ao app
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto min-h-screen w-full max-w-5xl px-4 py-8 md:px-8">
      <header className="mb-8 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Logo size={32} />
          <span className="hidden items-center gap-1.5 rounded-full bg-brand/10 px-3 py-1 text-xs font-semibold text-brand-deep sm:flex">
            <ShieldCheck size={13} /> Painel administrativo
          </span>
        </div>
        <Link href="/dashboard" className="text-sm font-semibold text-brand hover:text-brand-vivid">
          Voltar ao app
        </Link>
      </header>

      {/* Contadores */}
      {contadores && (
        <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Kpi rotulo="Cadastros" valor={contadores.total} />
          <Kpi rotulo="Últimos 7 dias" valor={contadores.ultimos7} />
          <Kpi rotulo="Usaram em 7 dias" valor={contadores.ativos7 ?? 0} destaque />
          <Kpi rotulo="Montaram 1ª ficha" valor={contadores.comFicha} destaque />
          <Kpi rotulo="Com WhatsApp" valor={contadores.comTelefone} />
          <Kpi rotulo="Vendas pagas" valor={contadores.vendas ?? 0} destaque />
        </div>
      )}

      <AdminRecusas lojas={recusas} />

      <AdminParados
        key={`${lembretes}-${versaoFaixas}`}
        lojas={parados}
        lembretesAtivos={lembretes}
        onLembretes={(v) => salvarConfig("lembretes_ativos", v)}
      />

      {/* Venda do acesso */}
      <Card className="mb-8">
        <h2 className="text-sm font-bold text-ink">Assinatura (Asaas)</h2>
        <p className="mt-1 text-xs text-muted">
          Desligada, todo mundo que cria conta entra. Ligada, conta NOVA cadastra o cartão de
          crédito para entrar: ganha os dias grátis e, depois, a mensalidade renova sozinha todo mês
          até o lojista cancelar. Os bônus liberam no 1º pagamento. Quem já tinha conta antes de
          ligar fica como cortesia, sem prazo.
        </p>

        {statusCobranca && (
          <ul className="mt-4 space-y-1 text-sm">
            <ItemStatus ok={statusCobranca.chaveAsaas} texto="Chave da API do Asaas (ASAAS_API_KEY)" />
            <ItemStatus ok={statusCobranca.tokenWebhook} texto="Token do webhook (ASAAS_WEBHOOK_TOKEN)" />
            <li className="text-xs text-muted">
              Ambiente:{" "}
              <strong className="text-ink">
                {statusCobranca.ambiente === "production" ? "produção (cobra de verdade)" : "sandbox (teste)"}
              </strong>{" "}
              · pelo começo da chave, ou pelo ASAAS_ENV
            </li>
          </ul>
        )}

        <TesteAsaas />

        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label>
            <Rotulo ajuda="0 = sem teste, cobra na hora">Dias grátis</Rotulo>
            <Input
              inputMode="numeric"
              className="w-24"
              value={diasTeste}
              onChange={(e) => setDiasTeste(e.target.value.replace(/\D/g, "").slice(0, 2))}
              placeholder="7"
            />
          </label>
          <label>
            <Rotulo ajuda="Cobrada todo mês no cartão">Mensalidade (R$)</Rotulo>
            <Input
              inputMode="decimal"
              className="w-32"
              value={precoRenovacao}
              onChange={(e) => setPrecoRenovacao(e.target.value)}
              placeholder="19,90"
            />
          </label>
          {cobrancaAtiva ? (
            <>
              <Botao onClick={() => gravarCobranca(true)}>Salvar</Botao>
              <Botao variante="secundario" onClick={() => gravarCobranca(false)}>
                Desligar cobrança
              </Botao>
            </>
          ) : (
            <>
              <Botao
                onClick={() => gravarCobranca(true)}
                disabled={!statusCobranca?.chaveAsaas || !statusCobranca?.tokenWebhook}
              >
                Ligar cobrança
              </Botao>
              <Botao variante="secundario" onClick={() => gravarCobranca(false)}>
                Só salvar
              </Botao>
            </>
          )}
        </div>
        <p className="mt-2 text-xs font-semibold">
          Situação:{" "}
          <span className={cobrancaAtiva ? "text-profit" : "text-muted"}>
            {cobrancaAtiva ? "cobrança LIGADA" : "cobrança desligada"}
          </span>
        </p>
        {(!statusCobranca?.chaveAsaas || !statusCobranca?.tokenWebhook) && !cobrancaAtiva && (
          <p className="mt-1 text-xs text-warn">
            Para ligar, configure as duas variáveis na Vercel e faça um novo deploy.
          </p>
        )}
        {msgCobranca && <p className="mt-2 text-sm font-medium text-profit">{msgCobranca}</p>}
      </Card>

      <AdminMateriais />

      {/* Config */}
      <Card className="mb-8">
        <h2 className="text-sm font-bold text-ink">Configuração</h2>
        <p className="mt-1 text-xs text-muted">
          Trocas aqui valem para todos, sem novo deploy.
        </p>

        <div className="mt-4">
          <p className="mb-2 text-sm font-semibold text-brand-deep">Vídeos</p>
          <p className="mb-3 text-xs text-muted">
            Cole o endereço do vídeo no YouTube (ou só o ID). Vazio, o “Ver em vídeo” não aparece. O vídeo pode ser “não
            listado”, mas não “privado”.
          </p>
          {GRUPOS_VIDEO.map((g) => (
            <div key={g.titulo} className="mb-4">
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">{g.titulo}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {g.videos.map(([k, rotulo]) => (
                  <label key={k}>
                    <Rotulo>{rotulo}</Rotulo>
                    <Input
                      value={videos[k] ?? ""}
                      onChange={(e) => setVideos({ ...videos, [k]: e.target.value })}
                      placeholder="https://youtu.be/…"
                    />
                    {videos[k]?.trim() && !idDoVideo(videos[k]) && (
                      <span className="mt-1 block text-xs font-medium text-loss">Não parece um vídeo do YouTube.</span>
                    )}
                  </label>
                ))}
              </div>
            </div>
          ))}
          <Botao
            disabled={GRUPOS_VIDEO.some((g) => g.videos.some(([k]) => videos[k]?.trim() && !idDoVideo(videos[k])))}
            onClick={() =>
              salvarConfig(
                "tutorial_videos",
                Object.fromEntries(GRUPOS_VIDEO.flatMap((g) => g.videos.map(([k]) => [k, idDoVideo(videos[k])])))
              )
            }
          >
            Salvar vídeos
          </Botao>
        </div>

        <AdminAjuda key={`ajuda-${versaoFaixas}`} numero={ajuda.numero} convite={ajuda.convite} onSalvar={salvarConfig} />

        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <label>
            <Rotulo>Meta de lucro padrão (R$)</Rotulo>
            <Input value={meta} onChange={(e) => setMeta(e.target.value)} inputMode="decimal" />
          </label>
        </div>

        <p className="mb-1 mt-6 text-sm font-semibold text-brand-deep">Taxas dos apps de delivery (%)</p>
        <p className="mb-3 text-xs text-muted">
          Comissão + pagamento pelo app. É o número que já vem preenchido quando o lojista escolhe o
          app e o plano em Minha loja (ele pode trocar pelo do contrato). Vazio = “não divulgada”: o
          lojista digita. Quem já escolheu não muda sozinho.
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          {PLATAFORMAS.map((p) => (
            <div key={p.id} className="rounded-xl border border-line p-3">
              <p className="text-sm font-bold text-ink">{p.nome}</p>
              {p.planos.map((pl) => (
                <label key={pl.modelo} className="mt-2 block">
                  <Rotulo ajuda={pl.quemEntrega}>{pl.nome}</Rotulo>
                  <Input
                    inputMode="decimal"
                    className="w-28"
                    value={taxasApps[`${p.id}.${pl.modelo}`] ?? ""}
                    placeholder="não divulgada"
                    onChange={(e) => setTaxasApps({ ...taxasApps, [`${p.id}.${pl.modelo}`]: e.target.value })}
                  />
                </label>
              ))}
            </div>
          ))}
        </div>
        <div className="mt-3 flex items-center gap-2">
          <Botao
            variante="secundario"
            onClick={() => {
              salvarConfig("meta_lucro_padrao", Number(String(meta).replace(",", ".")));
              salvarConfig("taxas_plataformas", deCampos(taxasApps));
            }}
          >
            Salvar taxas e meta
          </Botao>
          {msg && <span className="text-sm font-medium text-profit">{msg}</span>}
        </div>

        <AdminFaixas
          key={versaoFaixas}
          inicial={faixas}
          onSalvar={(f) => salvarConfig("faixas_insumo", f)}
        />

        <AdminPesos
          key={`pesos-${versaoFaixas}`}
          inicial={pesos}
          onSalvar={(l) => salvarConfig("pesos_medios", l)}
        />
      </Card>

      {/* Lista */}
      <div className="mb-3 flex items-center gap-2">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <Input
            className="pl-9"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por nome, e-mail ou telefone…"
          />
        </div>
        <select
          value={ordem}
          onChange={(e) => setOrdem(e.target.value as "cadastro" | "visita" | "alertas")}
          aria-label="Ordenar a lista"
          className="h-11 rounded-xl border border-line bg-card px-3 text-sm text-ink"
        >
          <option value="cadastro">Mais novos</option>
          <option value="visita">Última visita</option>
          <option value="alertas">Mais alertas</option>
        </select>
        <Botao variante="secundario" onClick={exportarCsv} className="whitespace-nowrap">
          <span className="flex items-center gap-1.5">
            <Download size={15} /> Exportar CSV
          </span>
        </Botao>
      </div>

      {filtrados.length === 0 ? (
        <Vazio>Nenhum cadastro encontrado.</Vazio>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-line">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-brand/8 text-left text-xs uppercase tracking-wide text-brand-deep">
              <tr>
                <th className="px-4 py-3">Nome</th>
                <th className="px-4 py-3">E-mail</th>
                <th className="px-4 py-3">WhatsApp</th>
                <th className="px-4 py-3">Cadastro</th>
                <th className="px-4 py-3">Última visita</th>
                <th className="px-4 py-3 text-center">Tutorial</th>
                <th className="px-4 py-3 text-center">Fichas</th>
                <th className="px-4 py-3 text-center" title="Itens em “Revisar meu cadastro” desta conta">Alertas</th>
                <th className="px-4 py-3 text-center">Acesso</th>
                <th className="px-4 py-3 text-right">Ação</th>
              </tr>
            </thead>
            <tbody>
              {filtrados.map((r) => (
                <tr key={r.id} className="border-t border-line">
                  <td className="px-4 py-3 font-medium text-ink">
                    {r.nome}
                    {r.bloqueado && (
                      <span className="ml-2 rounded bg-loss-soft px-1.5 py-0.5 text-[10px] font-semibold text-loss">
                        bloqueado
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-muted">{r.email ?? "—"}</td>
                  <td className="px-4 py-3">
                    {r.telefone ? (
                      <a
                        href={`https://wa.me/${r.telefone}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-brand hover:text-brand-vivid"
                      >
                        <MessageCircle size={13} />
                        {telefoneParaExibir(r.telefone)}
                      </a>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-muted">{formatarData(r.created_at)}</td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <UltimaVisita r={r} />
                  </td>
                  <td className="px-4 py-3 text-center">{r.onboarding_ok ? "✓" : "—"}</td>
                  <td className="px-4 py-3 text-center font-semibold text-brand-deep">{r.fichas}</td>
                  <td className={`px-4 py-3 text-center font-semibold ${r.alertas ? "text-warn" : "text-muted"}`}>
                    {r.alertas ?? "—"}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <SeloAcesso r={r} />
                    <div className="mt-1 flex justify-center gap-1">
                      <button
                        onClick={() => mudarAcesso(r)}
                        title={r.acesso === "liberado" ? "Tirar a cortesia" : "Dar cortesia sem prazo"}
                        className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-muted ring-1 ring-line hover:text-brand"
                      >
                        {r.acesso === "liberado" ? "tirar cortesia" : "cortesia"}
                      </button>
                      {r.acesso !== "liberado" && (
                        <button
                          onClick={() => maisUmMes(r)}
                          title="Somar 1 mês (ex.: pagou por fora do app)"
                          className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-muted ring-1 ring-line hover:text-brand"
                        >
                          +1 mês
                        </button>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => toggleBloqueio(r)}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                        r.bloqueado
                          ? "bg-profit-soft text-profit hover:opacity-80"
                          : "bg-loss-soft text-loss hover:opacity-80"
                      }`}
                    >
                      {r.bloqueado ? (
                        <>
                          <RotateCcw size={13} /> Restaurar
                        </>
                      ) : (
                        <>
                          <Ban size={13} /> Revogar
                        </>
                      )}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

interface DiagnosticoAsaas {
  ok: boolean;
  status?: number | null;
  endereco?: string;
  ambienteDaVariavel?: string;
  ambienteUsado?: string;
  ambientePelaChave?: boolean;
  prefixoDaChave?: string;
  tamanhoDaChave?: number;
  cifroesNaChave?: number;
  chaveTinhaEspacoOuAspas?: boolean;
  mensagem: string;
}

/** Botão que pergunta ao Asaas se a chave deste deploy é aceita. */
function TesteAsaas() {
  const [testando, setTestando] = useState(false);
  const [diag, setDiag] = useState<DiagnosticoAsaas | null>(null);

  async function testar() {
    setTestando(true);
    setDiag(null);
    try {
      const res = await fetch("/api/admin/asaas", { cache: "no-store" });
      const data = (await res.json().catch(() => ({}))) as Partial<DiagnosticoAsaas> & { erro?: string };
      setDiag({ ...data, ok: Boolean(data.ok), mensagem: data.mensagem ?? data.erro ?? `HTTP ${res.status}` });
    } catch {
      setDiag({ ok: false, mensagem: "Não consegui falar com o servidor do app." });
    } finally {
      setTestando(false);
    }
  }

  return (
    <div className="mt-4 rounded-xl border border-line bg-surface p-3">
      <div className="flex flex-wrap items-center gap-3">
        <Botao variante="secundario" onClick={testar} disabled={testando}>
          {testando ? "Testando..." : "Testar conexão com o Asaas"}
        </Botao>
        <span className="text-xs text-muted">Só lê; não cria nada no Asaas.</span>
      </div>
      {diag && (
        <div className="mt-3 text-xs">
          <p className={`font-bold ${diag.ok ? "text-profit" : "text-loss"}`}>
            {diag.ok ? "✓ " : "✗ "}
            {diag.mensagem}
            {diag.status ? ` (HTTP ${diag.status})` : ""}
          </p>
          {diag.endereco && (
            <ul className="mt-2 space-y-0.5 text-muted">
              <li>
                Endereço usado: <strong className="text-ink">{diag.endereco}</strong>
              </li>
              <li>
                Ambiente usado: <strong className="text-ink">{diag.ambienteUsado}</strong>{" "}
                {diag.ambientePelaChave ? "(pelo começo da chave)" : `(pelo ASAAS_ENV = ${diag.ambienteDaVariavel})`}
              </li>
              <li>
                Começo da chave: <strong className="text-ink">{diag.prefixoDaChave}…</strong> ·{" "}
                {diag.tamanhoDaChave} caracteres · {diag.cifroesNaChave} sinal(is) de $
                {diag.chaveTinhaEspacoOuAspas ? " · tinha espaço/aspas (limpo automaticamente)" : ""}
              </li>
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function SeloAcesso({ r }: { r: RestauranteAdmin }) {
  if (r.acesso === "liberado") {
    return <span className="rounded-full bg-profit-soft px-2.5 py-1 text-[11px] font-semibold text-profit">cortesia</span>;
  }
  if (!r.acesso_ate) {
    return <span className="rounded-full bg-warn-soft px-2.5 py-1 text-[11px] font-semibold text-warn">sem assinatura</span>;
  }
  const data = new Date(r.acesso_ate).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  if (!r.assinatura_valida) {
    return <span className="rounded-full bg-loss-soft px-2.5 py-1 text-[11px] font-semibold text-loss">venceu {data}</span>;
  }
  const rotulo =
    r.assinatura_status === "teste"
      ? `teste até ${new Date(r.teste_ate ?? r.acesso_ate).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`
      : r.assinatura_status === "ativa"
        ? `assinante · ${data}`
        : r.assinatura_status === "cancelada"
          ? `cancelou · usa até ${data}`
          : `até ${data}`;
  const cor =
    r.assinatura_status === "teste"
      ? "bg-brand/10 text-brand-deep"
      : r.assinatura_status === "cancelada"
        ? "bg-warn-soft text-warn"
        : "bg-profit-soft text-profit";
  return <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${cor}`}>{rotulo}</span>;
}

function ItemStatus({ ok, texto }: { ok: boolean; texto: string }) {
  return (
    <li className="flex items-center gap-2">
      <span className={`h-2 w-2 rounded-full ${ok ? "bg-profit" : "bg-loss"}`} />
      <span className={ok ? "text-ink" : "text-loss"}>
        {texto} — {ok ? "configurada" : "faltando"}
      </span>
    </li>
  );
}

function Kpi({ rotulo, valor, destaque }: { rotulo: string; valor: number; destaque?: boolean }) {
  return (
    <div
      className={`rounded-2xl border p-4 ${
        destaque ? "border-profit/40 bg-profit-soft" : "border-line bg-card"
      }`}
    >
      <p className="text-xs text-muted">{rotulo}</p>
      <p className={`mt-1 text-2xl font-extrabold ${destaque ? "text-profit" : "text-brand-deep"}`}>
        {valor}
      </p>
    </div>
  );
}

/** "hoje 14:32" / "ontem" / "há 9 dias"; sumido há uma semana fica em destaque. */
function UltimaVisita({ r }: { r: RestauranteAdmin }) {
  const sumido = r.dias_sem_visita === null || r.dias_sem_visita >= DIAS_PARA_SUMIDO;
  return (
    <span
      title={r.ultima_visita ? formatarDataHora(r.ultima_visita) : "Ainda não abriu o app"}
      className={`text-xs font-medium ${
        r.dias_sem_visita === 0 ? "text-profit" : sumido ? "text-warn" : "text-muted"
      }`}
    >
      {textoUltimaVisita(r.ultima_visita, r.dias_sem_visita)}
    </span>
  );
}

function formatarDataHora(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatarData(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("pt-BR");
  } catch {
    return iso.slice(0, 10);
  }
}

/** Taxas de cada app/plano -> textos dos campos ("" = não divulgada). */
function paraCampos(t: TaxasPlataformas): Record<string, string> {
  const campos: Record<string, string> = {};
  for (const p of PLATAFORMAS) {
    for (const pl of p.planos) {
      const v = t[p.id][pl.modelo];
      campos[`${p.id}.${pl.modelo}`] = v === null ? "" : String(v).replace(".", ",");
    }
  }
  return campos;
}

/** Textos dos campos -> o JSON gravado em config_app (vazio ou inválido = null). */
function deCampos(campos: Record<string, string>): Record<string, Record<string, number | null>> {
  const saida: Record<string, Record<string, number | null>> = {};
  for (const p of PLATAFORMAS) {
    saida[p.id] = {};
    for (const pl of p.planos) {
      const n = Number((campos[`${p.id}.${pl.modelo}`] ?? "").replace(",", "."));
      const bruto = (campos[`${p.id}.${pl.modelo}`] ?? "").trim();
      saida[p.id][pl.modelo] = bruto && Number.isFinite(n) && n >= 0 && n <= 60 ? n : null;
    }
  }
  return saida;
}
