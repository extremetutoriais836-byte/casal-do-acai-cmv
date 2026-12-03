import Image from "next/image";

/**
 * Marca Locus Company.
 *
 * Os desenhos moram em public/ como SVG, reconstruídos a partir do logo
 * oficial: o "L" e o "us" (contornos da própria Manrope Bold) e a fita do
 * infinito no lugar de "oc", nas cores oficiais.
 *
 *   locus-logo-escuro.svg  letras prateadas — SÓ sobre fundo escuro
 *   locus-logo-claro.svg   letras grafite   — para o painel (fundo claro)
 *   locus-simbolo.svg      só a fita        — espaços pequenos
 *
 * São arquivos à parte, e não SVG embutido, de propósito: cada um tem o
 * seu próprio documento, então os ids de gradiente e máscara não colidem
 * quando dois logos aparecem na mesma página (sidebar + topo do celular).
 * `unoptimized` porque o otimizador do Next não processa SVG.
 */

const PROPORCAO = 1710 / 480; // viewBox do wordmark

export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <Image
      src="/locus-simbolo.svg"
      alt="Locus"
      width={Math.round(size * 2)}
      height={size}
      unoptimized
      priority
    />
  );
}

export function Logo({
  size = 36,
  variant = "light",
  comProduto = true,
}: {
  /** Altura do wordmark, em px. */
  size?: number;
  /** "dark" = sobre fundo escuro (prata); "light" = sobre fundo claro (grafite). */
  variant?: "light" | "dark";
  /** Mostra "Calculadora de CMV" junto da marca. */
  comProduto?: boolean;
}) {
  const escuro = variant === "dark";
  return (
    <span className="inline-flex select-none flex-col items-start gap-1.5">
      <Image
        src={escuro ? "/locus-logo-escuro.svg" : "/locus-logo-claro.svg"}
        alt="Locus"
        height={size}
        width={Math.round(size * PROPORCAO)}
        unoptimized
        priority
      />
      {comProduto && (
        <span
          className={`pl-[2px] text-[10px] font-bold tracking-[0.22em] ${
            escuro ? "text-brand-light" : "text-brand"
          }`}
        >
          CALCULADORA DE CMV
        </span>
      )}
    </span>
  );
}
