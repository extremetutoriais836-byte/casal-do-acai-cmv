import { describe, it, expect } from "vitest";
import { diasDesdeVisita, textoUltimaVisita } from "./visita";

// 08/12/2026 às 10:00 em Brasília (13:00 UTC).
const AGORA = new Date("2026-12-08T13:00:00Z");

describe("última visita", () => {
  it("nunca visitou", () => {
    expect(diasDesdeVisita(null, AGORA)).toBeNull();
    expect(textoUltimaVisita(null, null)).toBe("nunca");
  });

  it("hoje, pelo dia de Brasília", () => {
    const iso = "2026-12-08T11:32:00Z"; // 08:32 em Brasília
    const d = diasDesdeVisita(iso, AGORA);
    expect(d).toBe(0);
    expect(textoUltimaVisita(iso, d)).toBe("hoje 08:32");
  });

  it("02:00 UTC de hoje ainda é ontem em Brasília", () => {
    const iso = "2026-12-08T02:00:00Z"; // 23:00 do dia 07 em Brasília
    const d = diasDesdeVisita(iso, AGORA);
    expect(d).toBe(1);
    expect(textoUltimaVisita(iso, d)).toBe("ontem 23:00");
  });

  it("há vários dias", () => {
    const iso = "2026-11-28T15:00:00Z";
    const d = diasDesdeVisita(iso, AGORA);
    expect(d).toBe(10);
    expect(textoUltimaVisita(iso, d)).toBe("há 10 dias");
  });

  it("data inválida conta como nunca", () => {
    expect(diasDesdeVisita("lixo", AGORA)).toBeNull();
  });
});
