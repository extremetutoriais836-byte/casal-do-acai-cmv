/** Formatação e conversões — puro, sem dependências. */

const brlFmt = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

/** R$ 1.234,56 */
export function brl(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return brlFmt.format(n);
}

/** Número pt-BR com casas fixas. */
export function num(n: number | null | undefined, casas = 2): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return n.toLocaleString("pt-BR", {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  });
}

/** 12,5 % */
export function pct(n: number | null | undefined, casas = 1): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return `${num(n, casas)}%`;
}

/**
 * Aceita decimal no formato brasileiro ("1.234,56", "12,5") e também "12.5".
 * Retorna NaN se não parsear.
 */
export function parseDecimalBR(input: string | number | null | undefined): number {
  if (typeof input === "number") return input;
  if (!input) return NaN;
  const s = String(input).trim();
  if (s === "") return NaN;
  // Se tem vírgula, assume vírgula = decimal e ponto = milhar.
  if (s.includes(",")) {
    return parseFloat(s.replace(/\./g, "").replace(",", "."));
  }
  return parseFloat(s);
}

/** Unidades cujo insumo é comprado "grande" mas usado "pequeno" (÷1000). */
export function unidadeEscalavel(unidade: string): boolean {
  const u = unidade.trim().toLowerCase();
  return u === "kg" || u === "l";
}

/** Como o usuário DIGITA a quantidade na ficha, dado a unidade do insumo. */
export function unidadeDigitacao(unidade: string): string {
  const u = unidade.trim().toLowerCase();
  if (u === "kg") return "g";
  if (u === "l") return "ml";
  return unidade;
}

/**
 * Converte a quantidade DIGITADA pelo usuário para a quantidade a ARMAZENAR
 * na unidade original do insumo (p/ a view vw_cmv_ficha continuar correta).
 *   insumo em kg  -> usuário digita g   -> armazena / 1000 (150 g -> 0,15 kg)
 *   insumo em L   -> usuário digita ml  -> armazena / 1000
 *   insumo em un/g/ml -> armazena igual
 */
export function conversao(quantidadeDigitada: number, unidadeInsumo: string): number {
  return unidadeEscalavel(unidadeInsumo)
    ? quantidadeDigitada / 1000
    : quantidadeDigitada;
}

/** Inverso de conversao(): valor armazenado -> valor para exibir no input. */
export function paraDigitacao(quantidadeArmazenada: number, unidadeInsumo: string): number {
  return unidadeEscalavel(unidadeInsumo)
    ? quantidadeArmazenada * 1000
    : quantidadeArmazenada;
}

/* ------------------------------------------------------------------ *
 *  Telefone / WhatsApp (Brasil)
 *
 *  Armazenamos SOMENTE DÍGITOS com DDI: 5511987654321 — formato que o
 *  WhatsApp aceita direto em https://wa.me/<numero>, sem limpeza extra.
 * ------------------------------------------------------------------ */

export function somenteDigitos(v: string): string {
  return (v ?? "").replace(/\D/g, "");
}

/** Máscara para digitação: (11) 98765-4321 */
export function mascaraTelefone(v: string): string {
  const d = somenteDigitos(v).slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

/**
 * Válido = 10 dígitos (fixo) ou 11 (celular, com o 9). O DDD brasileiro
 * começa em 11, então o primeiro dígito nunca é 0.
 */
export function telefoneValido(v: string): boolean {
  const d = somenteDigitos(v);
  if (d.length !== 10 && d.length !== 11) return false;
  if (d[0] === "0") return false;
  if (d.length === 11 && d[2] !== "9") return false; // celular tem 9 na frente
  return true;
}

/** Para o banco: acrescenta o DDI 55 se ainda não estiver lá. */
export function telefoneParaArmazenar(v: string): string {
  const d = somenteDigitos(v);
  return d.startsWith("55") && d.length >= 12 ? d : `55${d}`;
}

/** Para exibir: 5511987654321 -> (11) 98765-4321 */
export function telefoneParaExibir(v: string | null | undefined): string {
  if (!v) return "—";
  const d = somenteDigitos(v);
  const local = d.startsWith("55") && d.length >= 12 ? d.slice(2) : d;
  return mascaraTelefone(local) || "—";
}

/* ------------------------------------------------------------------ *
 *  CPF / CNPJ — o Asaas exige um dos dois para emitir cobrança.
 * ------------------------------------------------------------------ */

function digitoVerificador(base: string, pesos: number[]): number {
  const soma = base.split("").reduce((acc, d, i) => acc + Number(d) * pesos[i], 0);
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

export function cpfValido(v: string): boolean {
  const d = somenteDigitos(v);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const d1 = digitoVerificador(d.slice(0, 9), [10, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = digitoVerificador(d.slice(0, 10), [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
  return d1 === Number(d[9]) && d2 === Number(d[10]);
}

export function cnpjValido(v: string): boolean {
  const d = somenteDigitos(v);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const d1 = digitoVerificador(d.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = digitoVerificador(d.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return d1 === Number(d[12]) && d2 === Number(d[13]);
}

/** CPF (11 dígitos) ou CNPJ (14). */
export function documentoValido(v: string): boolean {
  const d = somenteDigitos(v);
  return d.length === 11 ? cpfValido(d) : d.length === 14 ? cnpjValido(d) : false;
}

/** Máscara enquanto digita: 123.456.789-09 ou 12.345.678/0001-90 */
export function mascaraDocumento(v: string): string {
  const d = somenteDigitos(v).slice(0, 14);
  if (d.length <= 11) {
    return d
      .replace(/^(\d{3})(\d)/, "$1.$2")
      .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
      .replace(/\.(\d{3})(\d{1,2})$/, ".$1-$2");
  }
  return d
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d{1,2})$/, "$1-$2");
}

/** 10/04/2026, no fuso de São Paulo. */
export function dataBR(iso: string | Date | null | undefined): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(iso));
}
