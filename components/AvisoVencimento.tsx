"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarClock } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { dataBR } from "@/lib/format";
import { diasRestantes } from "@/lib/acesso";
import { mensal } from "@/lib/oferta";

/** A partir de quantos dias antes do fim o aviso aparece. */
const AVISAR_COM = 5;
/** No teste, avisa nos últimos dias antes da 1ª cobrança. */
const AVISAR_TESTE_COM = 2;

/**
 * Faixa discreta no topo do app:
 *   - teste grátis acabando: avisa a data e o valor da 1ª cobrança
 *     automática, e onde cancelar (transparência antes de cobrar);
 *   - acesso sem renovação automática (cancelado ou pago avulso) perto do
 *     fim: convida a assinar.
 * Assinatura ativa não recebe aviso: ela renova sozinha.
 */
export function AvisoVencimento() {
  const { restaurante, config } = useApp();
  const pathname = usePathname();
  if (!config.cobrancaAtiva || !restaurante || restaurante.acesso !== "pendente") return null;
  if (pathname === "/assinatura") return null;

  const status = restaurante.assinatura_status;
  if (status === "ativa") return null;

  if (status === "teste") {
    const dias = diasRestantes(restaurante.teste_ate);
    if (dias === null || dias > AVISAR_TESTE_COM || dias < 0) return null;
    const quando = dias <= 0 ? "hoje" : dias === 1 ? "amanhã" : `em ${dias} dias`;
    return (
      <Faixa link="Ver ou cancelar" >
        Seu teste grátis termina <strong>{quando}</strong>. Em {dataBR(restaurante.teste_ate)} cobramos{" "}
        <strong>{mensal(config.precoRenovacao)}</strong> no cartão
        {restaurante.cartao_final ? ` final ${restaurante.cartao_final}` : ""}, com renovação automática.
        Para não ser cobrado, cancele antes.
      </Faixa>
    );
  }

  const dias = diasRestantes(restaurante.acesso_ate);
  if (dias === null || dias > AVISAR_COM || dias < 0) return null;
  const quando = dias <= 0 ? "hoje" : dias === 1 ? "amanhã" : `em ${dias} dias`;
  return (
    <Faixa link="Assinar">
      Seu acesso acaba <strong>{quando}</strong> ({dataBR(restaurante.acesso_ate)}). Assine com renovação
      automática para não perder o acesso — cancele quando quiser.
    </Faixa>
  );
}

function Faixa({ link, children }: { link: string; children: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-warn/30 bg-warn-soft px-4 py-3">
      <CalendarClock size={18} className="shrink-0 text-warn" />
      <p className="min-w-0 flex-1 text-sm text-ink">{children}</p>
      <Link
        href="/assinatura"
        className="shrink-0 rounded-lg bg-brand px-3 py-2 text-xs font-semibold text-white hover:bg-brand-vivid"
      >
        {link}
      </Link>
    </div>
  );
}
