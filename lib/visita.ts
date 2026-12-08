/**
 * Última visita do lojista, como o painel admin mostra.
 *
 * Conta em DIAS DE CALENDÁRIO no fuso de Brasília — "ontem" é o dia de
 * ontem, não "entre 24 e 48 horas atrás". Puro: o relógio entra como
 * argumento, para testar e para a conta ser feita no servidor.
 */

const FUSO = "America/Sao_Paulo";

/** "2026-12-08" no fuso de Brasília. */
function diaEmBrasilia(d: Date): string {
  return d.toLocaleDateString("en-CA", { timeZone: FUSO });
}

/** Quantos dias de calendário entre a visita e agora (0 = hoje). null = nunca. */
export function diasDesdeVisita(iso: string | null, agora: Date): number | null {
  if (!iso) return null;
  const visita = new Date(iso);
  if (Number.isNaN(visita.getTime())) return null;
  const a = Date.parse(diaEmBrasilia(visita));
  const b = Date.parse(diaEmBrasilia(agora));
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

/** "hoje 14:32", "ontem 09:10", "há 5 dias", "nunca". */
export function textoUltimaVisita(iso: string | null, dias: number | null): string {
  if (!iso || dias === null) return "nunca";
  const hora = new Date(iso).toLocaleTimeString("pt-BR", {
    timeZone: FUSO,
    hour: "2-digit",
    minute: "2-digit",
  });
  if (dias === 0) return `hoje ${hora}`;
  if (dias === 1) return `ontem ${hora}`;
  return `há ${dias} dias`;
}

/** Sumido há mais de uma semana: vale um contato. */
export const DIAS_PARA_SUMIDO = 7;
