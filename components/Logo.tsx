import Image from "next/image";

/**
 * Marca Locus Company.
 *
 * LOGO OFICIAL: o arquivo da marca ainda não está no repositório. Quando
 * estiver, coloque-o em `public/` e preencha os caminhos abaixo — o resto do
 * app troca sozinho. Duas versões porque o wordmark oficial é prateado e só
 * funciona sobre fundo escuro:
 *   escuro -> telas de entrada (fundo azul-marinho)
 *   claro  -> painel (fundo claro); se só houver a versão prateada, deixe
 *             `claro` nulo e o painel usa o wordmark tipográfico.
 * Enquanto os caminhos forem nulos, o app usa o wordmark tipográfico abaixo,
 * desenhado só com os tokens de cor.
 */
const LOGO_OFICIAL: {
  escuro: { src: string; largura: number; altura: number } | null;
  claro: { src: string; largura: number; altura: number } | null;
} = {
  escuro: null,
  claro: null,
};

/** Monograma — ícone quadrado (favicon, 404, espaços pequenos). */
export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      role="img"
      aria-label="Locus"
    >
      <rect width="48" height="48" rx="12" fill="var(--color-brand)" />
      <path d="M17 12h5v19h11v5H17V12Z" fill="#FFFFFF" />
      <circle cx="33" cy="15" r="3.2" fill="var(--color-brand-light)" />
    </svg>
  );
}

export function Logo({
  size = 36,
  variant = "light",
  comProduto = true,
}: {
  size?: number;
  variant?: "light" | "dark";
  /** Mostra "Calculadora de CMV" junto da marca. */
  comProduto?: boolean;
}) {
  const oficial = variant === "dark" ? LOGO_OFICIAL.escuro : LOGO_OFICIAL.claro;
  const produtoCor = variant === "dark" ? "var(--color-brand-light)" : "var(--color-brand)";

  if (oficial) {
    const altura = Math.round(size * 0.8);
    return (
      <span className="inline-flex flex-col gap-1 select-none">
        <Image
          src={oficial.src}
          alt="Locus"
          height={altura}
          width={Math.round((oficial.largura / oficial.altura) * altura)}
          priority
        />
        {comProduto && (
          <span
            className="text-[10px] font-bold tracking-[0.2em]"
            style={{ color: produtoCor }}
          >
            CALCULADORA DE CMV
          </span>
        )}
      </span>
    );
  }

  const nomeCor = variant === "dark" ? "#E6EAF2" : "var(--color-brand-deep)";

  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <LogoMark size={size} />
      <span className="leading-none">
        <span
          className="block font-extrabold tracking-tight"
          style={{ color: nomeCor, fontSize: Math.round(size * 0.55) }}
        >
          Locus
        </span>
        {comProduto && (
          <span
            className="mt-1 block text-[9px] font-bold tracking-[0.2em]"
            style={{ color: produtoCor }}
          >
            CALCULADORA DE CMV
          </span>
        )}
      </span>
    </span>
  );
}
