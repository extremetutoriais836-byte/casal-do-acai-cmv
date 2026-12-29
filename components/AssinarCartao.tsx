"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, CreditCard, Lock, RefreshCw } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { diasAteCobranca } from "@/lib/acesso";
import { dataBR, documentoValido, mascaraDocumento } from "@/lib/format";
import {
  bandeiraProvavel,
  cepValido,
  mascaraCartao,
  mascaraCep,
  mascaraValidade,
  problemaNoCartao,
  somenteDigitos,
} from "@/lib/cartao";
import { avisoAntesDoCartao, diasGratis, mensal } from "@/lib/oferta";

/**
 * Assinar no cartão: com dias grátis (quem nunca pagou nem testou), com a 1ª
 * mensalidade no fim do acesso atual (quem ainda tem dias) ou cobrada na hora. Quem decide de verdade é o servidor
 * (/api/checkout) — `comTeste` aqui só escolhe o texto da tela.
 *
 * O cartão vai deste formulário direto para /api/checkout, que repassa ao
 * Asaas. Nada fica guardado no navegador: os campos não são salvos e o
 * formulário é limpo depois do envio.
 */

const INTERVALO_MS = 5000;
const LIMITE_ESPERA_MS = 90_000;

function emDias(dias: number): string {
  const d = new Date(Date.now() + dias * 86_400_000);
  return d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

type Campo = "nome" | "numero" | "validade" | "cvv" | "documento" | "telefone" | "cep" | "numeroEndereco";

export function AssinarCartao({ comTeste }: { comTeste: boolean }) {
  const { config, restaurante, recarregarRestaurante } = useApp();
  // O servidor confere as condições de novo; se forem outras (ex.: o CPF já
  // usou o teste), ele devolve as reais, a tela muda e pede outro aceite.
  const [oferta, setOferta] = useState<{ dias: number; valor: number | null; teste: boolean } | null>(null);
  // Quem ainda tem acesso só é cobrado quando ele acabar, com teste ou sem.
  const dias = oferta
    ? oferta.dias
    : diasAteCobranca(comTeste ? config.diasTeste : 0, restaurante?.acesso_ate, new Date());
  const teste = oferta ? oferta.teste : comTeste;
  const valor = oferta ? oferta.valor : config.precoRenovacao;

  const [f, setF] = useState<Record<Campo, string>>({
    nome: "",
    numero: "",
    validade: "",
    cvv: "",
    documento: "",
    telefone: "",
    cep: "",
    numeroEndereco: "",
  });
  const [aceite, setAceite] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<{ campo?: string; texto: string } | null>(null);
  const [esperando, setEsperando] = useState<{ desde: number; validadeAntes: string | null } | null>(null);
  const [demorou, setDemorou] = useState(false);

  // Data da 1ª cobrança para mostrar. Calculada só no navegador: no
  // servidor ela não existe (e não pode mudar entre renderizações).
  const [primeiraCobranca, setPrimeiraCobranca] = useState<string | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- data local, só no navegador
    setPrimeiraCobranca(dias > 0 ? emDias(dias) : null);
  }, [dias]);

  // Cobrança na hora: espera o webhook confirmar.
  const confirmado =
    esperando !== null && (restaurante?.acesso_ate ?? null) !== esperando.validadeAntes;
  useEffect(() => {
    if (!esperando || confirmado) return;
    const t = setInterval(() => {
      void recarregarRestaurante();
      if (Date.now() - esperando.desde > LIMITE_ESPERA_MS) setDemorou(true);
    }, INTERVALO_MS);
    return () => clearInterval(t);
  }, [esperando, confirmado, recarregarRestaurante]);

  function mudar(campo: Campo, v: string) {
    const mascara: Partial<Record<Campo, (x: string) => string>> = {
      numero: mascaraCartao,
      validade: mascaraValidade,
      cvv: (x) => somenteDigitos(x).slice(0, 4),
      documento: mascaraDocumento,
      telefone: (x) => somenteDigitos(x).slice(0, 11),
      cep: mascaraCep,
    };
    setF((a) => ({ ...a, [campo]: (mascara[campo] ?? ((x: string) => x))(v) }));
    if (erro?.campo === campo) setErro(null);
  }

  function conferir(): { campo?: string; texto: string } | null {
    const p = problemaNoCartao(f);
    if (p) return { campo: p.campo, texto: p.erro };
    if (!documentoValido(f.documento)) return { campo: "documento", texto: "CPF ou CNPJ inválido." };
    const tel = somenteDigitos(f.telefone);
    if (tel.length !== 10 && tel.length !== 11) return { campo: "telefone", texto: "Celular com DDD (só números)." };
    if (!cepValido(f.cep)) return { campo: "cep", texto: "CEP com 8 números." };
    if (!f.numeroEndereco.trim()) return { campo: "numeroEndereco", texto: "Número do endereço (ou S/N)." };
    if (!aceite) return { campo: "aceite", texto: "Confirme que entendeu a renovação automática." };
    return null;
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    const problema = conferir();
    if (problema) {
      setErro(problema);
      return;
    }
    setErro(null);
    setEnviando(true);
    try {
      const resp = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cartao: { nome: f.nome, numero: f.numero, validade: f.validade, cvv: f.cvv },
          titular: { documento: f.documento, cep: f.cep, numeroEndereco: f.numeroEndereco, telefone: f.telefone },
          oferta: { dias, valor },
        }),
      });
      const dados = (await resp.json().catch(() => ({}))) as {
        teste?: boolean;
        cobrando?: boolean;
        liberado?: boolean;
        erro?: string;
        campo?: string;
        oferta?: { dias: number; valor: number; teste: boolean };
      };
      if (dados.oferta) {
        setOferta(dados.oferta);
        setAceite(false);
      }
      if (!resp.ok || dados.erro) {
        setErro({ campo: dados.campo, texto: dados.erro ?? "Não foi possível assinar agora. Tente de novo." });
        return;
      }
      // Deu certo: o cartão sai da memória da tela.
      setF((a) => ({ ...a, numero: "", validade: "", cvv: "" }));
      if (dados.cobrando) {
        setEsperando({ desde: Date.now(), validadeAntes: restaurante?.acesso_ate ?? null });
      }
      await recarregarRestaurante();
    } catch {
      setErro({ texto: "Sem conexão. Confira sua internet e tente de novo." });
    } finally {
      setEnviando(false);
    }
  }

  if (valor === null) {
    return (
      <p className="rounded-lg bg-surface px-4 py-3 text-sm text-muted ring-1 ring-line">
        As assinaturas abrem em breve. Se você já pagou, fale com o suporte.
      </p>
    );
  }

  if (esperando) {
    return confirmado ? (
      <div className="flex items-start gap-3 rounded-xl bg-profit-soft p-4 ring-1 ring-profit/30">
        <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-profit" />
        <p className="text-sm text-ink">
          <strong>Pagamento confirmado.</strong> Sua assinatura vale até{" "}
          <strong>{dataBR(restaurante?.acesso_ate ?? null)}</strong> e renova sozinha todo mês.
        </p>
      </div>
    ) : (
      <div className="rounded-xl bg-surface p-4 ring-1 ring-line">
        <p className="flex items-center gap-2 text-sm font-semibold text-ink">
          <RefreshCw size={15} className="animate-spin text-brand" /> Confirmando o pagamento no cartão…
        </p>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          {demorou
            ? "Está demorando mais que o normal. Confira em Minha assinatura se a cobrança foi recusada — lá dá para pagar por Pix ou boleto."
            : "Costuma levar poucos segundos. Esta tela avisa sozinha."}
        </p>
      </div>
    );
  }

  const campoClasse = (c: Campo) =>
    `mt-1 w-full rounded-lg border bg-surface px-3 py-2.5 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20 ${
      erro?.campo === c ? "border-loss" : "border-line"
    }`;
  const bandeira = bandeiraProvavel(f.numero);

  return (
    <form onSubmit={enviar} autoComplete="on" noValidate>
      {/* O que vai acontecer — antes de qualquer campo */}
      <div className="mb-5 rounded-xl bg-brand/5 p-4 ring-1 ring-brand/20">
        <p className="mb-2 flex items-center gap-2 text-sm font-bold text-brand-deep">
          <RefreshCw size={15} /> Assinatura com renovação automática
        </p>
        <ul className="space-y-1.5 text-xs leading-relaxed text-ink">
          {avisoAntesDoCartao(dias, valor, primeiraCobranca, teste).map((t) => (
            <li key={t} className="flex gap-2">
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-brand" />
              {t}
            </li>
          ))}
        </ul>
      </div>

      <fieldset className="space-y-3">
        <legend className="mb-1 flex items-center gap-2 text-sm font-bold text-ink">
          <CreditCard size={16} className="text-brand" /> Cartão de crédito
        </legend>
        <label className="block">
          <span className="text-xs font-medium text-muted">Nome impresso no cartão</span>
          <input
            autoComplete="cc-name"
            value={f.nome}
            onChange={(e) => mudar("nome", e.target.value.toUpperCase())}
            placeholder="MARIA S SILVA"
            className={campoClasse("nome")}
          />
        </label>
        <label className="block">
          <span className="flex justify-between text-xs font-medium text-muted">
            Número do cartão {bandeira && <span className="text-ink">{bandeira}</span>}
          </span>
          <input
            inputMode="numeric"
            autoComplete="cc-number"
            value={f.numero}
            onChange={(e) => mudar("numero", e.target.value)}
            placeholder="0000 0000 0000 0000"
            className={campoClasse("numero")}
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs font-medium text-muted">Validade</span>
            <input
              inputMode="numeric"
              autoComplete="cc-exp"
              value={f.validade}
              onChange={(e) => mudar("validade", e.target.value)}
              placeholder="MM/AA"
              className={campoClasse("validade")}
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-muted">Código (CVV)</span>
            <input
              inputMode="numeric"
              autoComplete="cc-csc"
              value={f.cvv}
              onChange={(e) => mudar("cvv", e.target.value)}
              placeholder="123"
              className={campoClasse("cvv")}
            />
          </label>
        </div>
      </fieldset>

      <fieldset className="mt-5 space-y-3">
        <legend className="mb-1 text-sm font-bold text-ink">Dados do titular do cartão</legend>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs font-medium text-muted">CPF ou CNPJ</span>
            <input
              inputMode="numeric"
              autoComplete="off"
              value={f.documento}
              onChange={(e) => mudar("documento", e.target.value)}
              placeholder="000.000.000-00"
              className={campoClasse("documento")}
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-muted">Celular com DDD</span>
            <input
              inputMode="tel"
              autoComplete="tel-national"
              value={f.telefone}
              onChange={(e) => mudar("telefone", e.target.value)}
              placeholder="11987654321"
              className={campoClasse("telefone")}
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-muted">CEP</span>
            <input
              inputMode="numeric"
              autoComplete="postal-code"
              value={f.cep}
              onChange={(e) => mudar("cep", e.target.value)}
              placeholder="00000-000"
              className={campoClasse("cep")}
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-muted">Número</span>
            <input
              autoComplete="off"
              value={f.numeroEndereco}
              onChange={(e) => mudar("numeroEndereco", e.target.value.slice(0, 10))}
              placeholder="123 ou S/N"
              className={campoClasse("numeroEndereco")}
            />
          </label>
        </div>
        <p className="text-[11px] text-muted">O banco do cartão confere estes dados com os do titular.</p>
      </fieldset>

      <label
        className={`mt-5 flex cursor-pointer items-start gap-3 rounded-xl p-3 ring-1 ${
          erro?.campo === "aceite" ? "bg-loss-soft ring-loss/40" : "bg-surface ring-line"
        }`}
      >
        <input
          type="checkbox"
          checked={aceite}
          onChange={(e) => {
            setAceite(e.target.checked);
            if (erro?.campo === "aceite") setErro(null);
          }}
          className="mt-0.5 h-4 w-4 shrink-0 accent-brand"
        />
        <span className="text-xs leading-relaxed text-ink">
          Entendi que a assinatura <strong>renova automaticamente por {mensal(valor)}</strong>
          {dias > 0 ? teste ? <> depois dos {diasGratis(dias)}</> : <> a partir de {primeiraCobranca}</> : null}, todo mês, neste cartão, e que posso{" "}
          <strong>cancelar a qualquer momento</strong> em Minha assinatura.
        </span>
      </label>

      {erro && <p className="mt-3 text-sm font-medium text-loss">{erro.texto}</p>}

      <button
        type="submit"
        disabled={enviando}
        className="mt-4 w-full rounded-xl bg-brand px-5 py-3.5 text-base font-bold text-white transition-colors hover:bg-brand-vivid disabled:opacity-60"
      >
        {enviando
          ? "Conferindo o cartão…"
          : dias > 0
            ? teste
              ? `Começar ${diasGratis(dias)}`
              : "Ativar a renovação automática"
            : `Assinar por ${mensal(valor)}`}
      </button>
      <p className="mt-2 text-center text-xs text-muted">
        {dias > 0 ? `Hoje: R$ 0,00 · depois ${mensal(valor)} · cancele quando quiser` : `Renova todo mês · cancele quando quiser`}
      </p>
      <p className="mt-3 flex items-start justify-center gap-1.5 text-center text-[11px] leading-relaxed text-muted">
        <Lock size={12} className="mt-0.5 shrink-0" /> Conexão segura. O cartão vai direto para o Asaas, que
        processa o pagamento; o app não guarda o número do cartão.
      </p>
    </form>
  );
}
