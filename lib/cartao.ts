/**
 * Cartão de crédito: máscara e conferência ANTES de mandar ao Asaas.
 *
 * Serve à tela (erro na hora, sem ida ao servidor) e ao servidor (que
 * confere de novo — a tela pode ser burlada). Nada aqui guarda ou registra
 * o número: as funções recebem e devolvem texto, só isso.
 */

export function somenteDigitos(v: string): string {
  return v.replace(/\D/g, "");
}

/** Algoritmo de Luhn: pega número digitado errado antes do Asaas. */
export function numeroCartaoValido(numero: string): boolean {
  const d = somenteDigitos(numero);
  if (d.length < 13 || d.length > 19) return false;
  let soma = 0;
  let dobrar = false;
  for (let i = d.length - 1; i >= 0; i--) {
    let n = d.charCodeAt(i) - 48;
    if (dobrar) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    soma += n;
    dobrar = !dobrar;
  }
  return soma % 10 === 0;
}

/** "4111111111111111" -> "4111 1111 1111 1111" (Amex: 4-6-5). */
export function mascaraCartao(v: string): string {
  const d = somenteDigitos(v).slice(0, 19);
  if (/^3[47]/.test(d)) {
    return [d.slice(0, 4), d.slice(4, 10), d.slice(10, 15)].filter(Boolean).join(" ");
  }
  return d.replace(/(\d{4})(?=\d)/g, "$1 ");
}

/** "0527" -> "05/27". */
export function mascaraValidade(v: string): string {
  const d = somenteDigitos(v).slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
}

/**
 * "05/27" ou "05/2027" -> { mes: "05", ano: "2027" }, se o cartão ainda
 * vale no mês de `agora`. Cartão vale até o último dia do mês impresso.
 */
export function lerValidade(v: string, agora: Date = new Date()): { mes: string; ano: string } | null {
  const m = v.trim().match(/^(\d{1,2})\s*\/\s*(\d{2}|\d{4})$/);
  if (!m) return null;
  const mes = Number(m[1]);
  if (mes < 1 || mes > 12) return null;
  const ano = m[2].length === 2 ? 2000 + Number(m[2]) : Number(m[2]);
  const anoAgora = agora.getUTCFullYear();
  const mesAgora = agora.getUTCMonth() + 1;
  if (ano < anoAgora || (ano === anoAgora && mes < mesAgora)) return null;
  if (ano > anoAgora + 20) return null;
  return { mes: String(mes).padStart(2, "0"), ano: String(ano) };
}

export function cvvValido(v: string): boolean {
  return /^\d{3,4}$/.test(v.trim());
}

export function cepValido(v: string): boolean {
  return somenteDigitos(v).length === 8;
}

/** "01310100" -> "01310-100". */
export function mascaraCep(v: string): string {
  const d = somenteDigitos(v).slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

/** Só para exibir: "visa", "mastercard"... Quem decide de verdade é o Asaas. */
export function bandeiraProvavel(numero: string): string | null {
  const d = somenteDigitos(numero);
  if (/^4/.test(d)) return "Visa";
  if (/^(5[1-5]|2(2[2-9]|[3-6]\d|7[01]|720))/.test(d)) return "Mastercard";
  if (/^3[47]/.test(d)) return "Amex";
  if (/^(4011|4312|4389|4514|4576|5041|5066|5067|509|6277|6362|6363|650|6516|6550)/.test(d)) return "Elo";
  if (/^(606282|3841)/.test(d)) return "Hipercard";
  return null;
}

export interface DadosCartao {
  nome: string;
  numero: string;
  validade: string;
  cvv: string;
}

export interface DadosTitular {
  documento: string;
  cep: string;
  numeroEndereco: string;
  telefone: string;
}

/** Primeiro problema encontrado, em português, ou null se está tudo certo. */
export function problemaNoCartao(c: DadosCartao, agora: Date = new Date()): { campo: string; erro: string } | null {
  if (c.nome.trim().split(/\s+/).length < 2) return { campo: "nome", erro: "Digite o nome como está no cartão." };
  if (!numeroCartaoValido(c.numero)) return { campo: "numero", erro: "Número do cartão inválido. Confira os dígitos." };
  if (!lerValidade(c.validade, agora)) return { campo: "validade", erro: "Validade inválida ou cartão vencido (use MM/AA)." };
  if (!cvvValido(c.cvv)) return { campo: "cvv", erro: "Código de segurança inválido (3 ou 4 números no verso)." };
  return null;
}
