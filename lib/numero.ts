/**
 * Leitura ESTRITA de número digitado no padrão brasileiro.
 *
 * O `parseDecimalBR` antigo aceitava "10kg" (virava 10), "1,2,3" (virava
 * 1,2), "-5", e lia "1.500" como 1,5 — e um preço errado em silêncio vira um
 * custo errado no copo. Aqui, o que não é claramente um número é recusado
 * com o motivo em português, e o que tem duas leituras ("1.500") é
 * devolvido como ambíguo, para a tela perguntar.
 *
 * Aceito: "12", "12,5", "1.234,56", "1.234.567", "1.5", "10.25", ",5",
 * e "R$" no começo. Recusado: vazio, letras, sinal, mais de uma vírgula,
 * pontos fora do lugar.
 */

export type LeituraNumero =
  | { ok: true; valor: number }
  | { ok: false; motivo: "vazio" | "texto" | "negativo"; mensagem: string }
  | { ok: false; motivo: "ambiguo"; mensagem: string; opcoes: [number, number] };

const MILHAR = /^\d{1,3}(\.\d{3})+$/;

export function lerNumeroBR(entrada: string | number | null | undefined): LeituraNumero {
  if (typeof entrada === "number") {
    if (!Number.isFinite(entrada)) return { ok: false, motivo: "texto", mensagem: "Digite um número." };
    if (entrada < 0) return { ok: false, motivo: "negativo", mensagem: "Use um número positivo." };
    return { ok: true, valor: entrada };
  }
  let s = String(entrada ?? "").trim();
  if (s === "") return { ok: false, motivo: "vazio", mensagem: "Preencha este campo." };

  s = s.replace(/^R\$\s*/i, "");
  if (s.startsWith("-")) return { ok: false, motivo: "negativo", mensagem: "Use um número positivo." };
  if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) {
    return { ok: false, motivo: "texto", mensagem: "Use só números, como 12,50." };
  }

  const virgulas = (s.match(/,/g) ?? []).length;
  if (virgulas > 1) return { ok: false, motivo: "texto", mensagem: "Use uma vírgula só, para os centavos." };

  if (virgulas === 1) {
    const [inteira, decimal] = s.split(",");
    if (decimal === "" || !/^\d+$/.test(decimal)) {
      return { ok: false, motivo: "texto", mensagem: "Depois da vírgula, só números." };
    }
    if (inteira !== "" && !/^\d+$/.test(inteira) && !MILHAR.test(inteira)) {
      return { ok: false, motivo: "texto", mensagem: "Número com pontos fora do lugar." };
    }
    return { ok: true, valor: Number(`${inteira.replace(/\./g, "") || "0"}.${decimal}`) };
  }

  const pontos = (s.match(/\./g) ?? []).length;
  if (pontos === 0) return { ok: true, valor: Number(s) };

  if (pontos === 1) {
    const [inteira, decimal] = s.split(".");
    if (inteira === "" || decimal === "") {
      return { ok: false, motivo: "texto", mensagem: "Número com ponto fora do lugar." };
    }
    // "1.500": um e meio ou mil e quinhentos? Só a pessoa sabe.
    if (decimal.length === 3 && inteira.length <= 3) {
      const comoDecimal = Number(`${inteira}.${decimal}`);
      const comoMilhar = Number(`${inteira}${decimal}`);
      return {
        ok: false,
        motivo: "ambiguo",
        mensagem: `“${s}” é ${textoNumero(comoDecimal)} ou ${textoNumero(comoMilhar)}?`,
        opcoes: [comoDecimal, comoMilhar],
      };
    }
    return { ok: true, valor: Number(s) };
  }

  if (MILHAR.test(s)) return { ok: true, valor: Number(s.replace(/\./g, "")) };
  return { ok: false, motivo: "texto", mensagem: "Número com pontos fora do lugar." };
}

/** Número como o lojista escreve: 1500 -> "1.500"; 1.5 -> "1,5". */
export function textoNumero(n: number): string {
  return n.toLocaleString("pt-BR", { maximumFractionDigits: 6 });
}

/** Número para voltar ao campo, sem separador de milhar: 1500 -> "1500"; 1.5 -> "1,5". */
export function numeroParaCampo(n: number): string {
  return String(n).replace(".", ",");
}
