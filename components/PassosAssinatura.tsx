import { Check } from "lucide-react";

/**
 * O caminho de quem chega pelo link, sempre à vista:
 *   1. criar a conta  ->  2. pagar  ->  3. usar
 *
 * Quem compra não sabe que o pagamento precisa de uma conta antes. Mostrar
 * os três passos — e em qual deles a pessoa está — evita que ela ache que
 * caiu na tela errada ao ver um cadastro quando queria comprar.
 *
 * `atual` = passo em andamento (0 = ainda não começou, na página de venda).
 */

function passos(dias: number) {
  return [
    { titulo: "Crie sua conta", detalhe: "1 minuto" },
    { titulo: "Cadastre o cartão", detalhe: dias > 0 ? "hoje: R$ 0,00" : "renova todo mês" },
    { titulo: dias > 0 ? `Use ${dias} dias grátis` : "Pronto", detalhe: "a calculadora abre" },
  ];
}

export function PassosAssinatura({
  atual,
  escuro = false,
  dias = 7,
}: {
  atual: 0 | 1 | 2 | 3;
  /** Sobre fundo escuro (telas de entrada). */
  escuro?: boolean;
  /** Dias grátis (config `dias_teste`); 0 = sem teste. */
  dias?: number;
}) {
  const PASSOS = passos(dias);
  return (
    <ol className="flex items-start gap-2" aria-label="Passos para assinar">
      {PASSOS.map((p, i) => {
        const n = i + 1;
        const feito = n < atual;
        const agora = n === atual;
        const bolinha = feito
          ? "bg-profit text-white"
          : agora
            ? escuro
              ? "bg-brand-light text-accent-ink"
              : "bg-brand text-white"
            : escuro
              ? "bg-white/10 text-white/60"
              : "bg-line text-muted";
        const titulo = escuro
          ? agora || feito
            ? "text-white"
            : "text-white/60"
          : agora || feito
            ? "text-ink"
            : "text-muted";
        return (
          <li key={p.titulo} className="flex min-w-0 flex-1 flex-col items-center text-center">
            <span
              aria-current={agora ? "step" : undefined}
              className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${bolinha}`}
            >
              {feito ? <Check size={14} strokeWidth={3} /> : n}
            </span>
            <span className={`mt-1.5 text-xs font-semibold leading-tight ${titulo}`}>{p.titulo}</span>
            <span className={`text-[10px] leading-tight ${escuro ? "text-white/50" : "text-muted"}`}>
              {p.detalhe}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
