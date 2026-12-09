"use client";

/** Primitivos de UI compartilhados pelas telas do painel. */

export function PageTitulo({
  titulo,
  subtitulo,
  etapa,
}: {
  titulo: string;
  subtitulo?: string;
  etapa?: string;
}) {
  return (
    <div data-tour="titulo-pagina" className="mb-6">
      {etapa && (
        <p className="text-xs font-semibold uppercase tracking-wide text-brand">{etapa}</p>
      )}
      <h1 className="text-2xl font-extrabold text-brand-deep">{titulo}</h1>
      {subtitulo && <p className="mt-1 text-sm text-muted">{subtitulo}</p>}
    </div>
  );
}

export function Card({
  children,
  className = "",
  tour,
}: {
  children: React.ReactNode;
  className?: string;
  /** Alvo do tour guiado (data-tour). */
  tour?: string;
}) {
  return (
    <div data-tour={tour} className={`rounded-2xl border border-line bg-card p-5 ${className}`}>
      {children}
    </div>
  );
}

export function Rotulo({ children, ajuda }: { children: React.ReactNode; ajuda?: string }) {
  return (
    <span className="mb-1 block">
      <span className="block text-sm font-medium text-ink">{children}</span>
      {ajuda && <span className="block text-xs text-muted">{ajuda}</span>}
    </span>
  );
}

/**
 * Largura cheia por padrão — a menos que quem chama peça outra (`w-24`,
 * `w-36`…). As duas classes juntas não funcionam: no CSS gerado `w-full`
 * vence, e o campo pequeno vira um campo largo que esmaga o texto ao lado.
 */
function largura(className: string | undefined): string {
  return /(^|\s)w-/.test(className ?? "") ? "" : "w-full";
}

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`${largura(props.className)} rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20 ${props.className ?? ""}`}
    />
  );
}

export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={`${largura(props.className)} rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20 ${props.className ?? ""}`}
    />
  );
}

export function Botao({
  children,
  variante = "primario",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variante?: "primario" | "secundario" | "perigo";
}) {
  const estilos: Record<string, string> = {
    primario: "bg-brand text-white hover:bg-brand-vivid",
    secundario: "bg-line/60 text-ink hover:bg-line",
    perigo: "bg-loss text-white hover:opacity-90",
  };
  return (
    <button
      {...props}
      className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-60 ${estilos[variante]} ${className}`}
    >
      {children}
    </button>
  );
}

export function Vazio({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line bg-card/60 p-8 text-center text-sm text-muted">
      {children}
    </div>
  );
}

/**
 * Busca de lista. Aparece só quando a lista justifica (`aPartirDe`), para não
 * poluir a tela de quem tem poucos itens — que é o caso no primeiro acesso.
 */
export function CampoBusca({
  valor,
  onChange,
  placeholder,
  total,
  mostrando,
  aPartirDe = 8,
}: {
  valor: string;
  onChange: (v: string) => void;
  placeholder: string;
  total: number;
  mostrando: number;
  aPartirDe?: number;
}) {
  if (total < aPartirDe && valor === "") return null;

  return (
    <div className="mb-3">
      <div className="relative">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" strokeLinecap="round" />
        </svg>
        <Input
          className="pl-9"
          value={valor}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          type="search"
        />
      </div>
      <p className="mt-1 px-1 text-xs text-muted">
        {valor ? `${mostrando} de ${total}` : `${total} no total`}
      </p>
    </div>
  );
}

/** Normaliza para busca: sem acento e sem caixa ("açaí" acha "acai"). */
export function normalizar(v: string): string {
  return v
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

/* ------------------------------------------------------------------ *
 *  Primitivos da v2
 * ------------------------------------------------------------------ */

/**
 * Interruptor de liga/desliga. É um <button role="switch"> de verdade, e
 * não um checkbox estilizado, para o leitor de tela anunciar o estado.
 */
export function Interruptor({
  ligado,
  onChange,
  rotulo,
  ocupado = false,
}: {
  ligado: boolean;
  onChange: (v: boolean) => void;
  rotulo: string;
  ocupado?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligado}
      aria-label={rotulo}
      disabled={ocupado}
      onClick={() => onChange(!ligado)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-60 ${
        ligado ? "bg-profit" : "bg-line"
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
          ligado ? "translate-x-6" : "translate-x-1"
        }`}
      />
    </button>
  );
}

/**
 * Ajuda curta num "?". Usa <details>/<summary> em vez de hover: no celular
 * não existe hover, e um title= não é tocável.
 */
export function Dica({ children }: { children: React.ReactNode }) {
  return (
    <details className="group relative inline-block align-middle">
      <summary
        aria-label="O que é isso?"
        className="ml-1 inline-flex h-4 w-4 cursor-pointer list-none items-center justify-center rounded-full bg-line text-[10px] font-bold text-muted marker:content-none hover:bg-brand hover:text-white"
      >
        ?
      </summary>
      <span className="absolute left-0 top-6 z-20 block w-60 rounded-lg border border-line bg-card p-3 text-xs font-normal leading-relaxed text-ink shadow-lg">
        {children}
      </span>
    </details>
  );
}

/** Pílula selecionável — as abas de copo. */
export function Chip({
  ativo,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { ativo?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className={`shrink-0 rounded-full border px-4 py-2 text-sm font-semibold transition-colors ${
        ativo
          ? "border-brand bg-brand text-white"
          : "border-line bg-card text-ink hover:border-brand/40 hover:text-brand"
      } ${props.className ?? ""}`}
    >
      {children}
    </button>
  );
}

/** Botão grande de avançar etapa, fixo no fim do conteúdo. */
export function ProximaEtapa({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      className="mt-8 flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-5 py-4 text-base font-bold text-white transition-colors hover:bg-brand-vivid"
    >
      {children}
    </a>
  );
}
