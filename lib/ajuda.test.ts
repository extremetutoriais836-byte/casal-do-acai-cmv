import { describe, expect, it } from "vitest";
import { AJUDAS, enderecoDoVideo, idDoVideo, lerConvite, linkDaLocus } from "./ajuda";
import type { InsumoRow } from "./cardapio";
import { diasSemConferir } from "./conferencia";

describe("vídeo do YouTube", () => {
  const ID = "AbC_d-12345";
  it("aceita o ID ou qualquer endereço copiado", () => {
    for (const t of [ID, ` ${ID} `, `https://youtu.be/${ID}`, `https://youtu.be/${ID}?si=xyz`, `https://www.youtube.com/watch?v=${ID}&t=10s`,
      `https://www.youtube.com/watch?app=desktop&v=${ID}`, `https://m.youtube.com/watch?v=${ID}`, `youtube.com/shorts/${ID}`, `https://www.youtube.com/embed/${ID}`]) {
      expect(idDoVideo(t), t).toBe(ID);
    }
  });
  it("o que não é vídeo do YouTube não vira nada", () => {
    for (const t of [null, undefined, "", "abc", "https://vimeo.com/123456789", `https://site.com/watch?v=${ID}`, "https://youtu.be/curto", `${ID}<script>`, `javascript:${ID}`]) {
      expect(idDoVideo(t), String(t)).toBeNull();
    }
  });
  it("toca no endereço sem cookie", () => expect(enderecoDoVideo(ID)).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/AbC_d-12345\?/));
  it("cada ajuda tem o seu vídeo", () => {
    const chaves = Object.values(AJUDAS).map((a) => a.video);
    expect(new Set(chaves).size).toBe(6);
  });
});

describe("WhatsApp e convite", () => {
  it("sem número, sem botão", () => {
    for (const n of [null, "", "123"]) expect(linkDaLocus(n, "ajuda")).toBeNull();
  });
  it("abre com a primeira frase e o nome da loja", () => {
    const l = linkDaLocus("5511987654321", "ajuda", "Açaí & Cia")!;
    expect(l.startsWith("https://wa.me/5511987654321?text=")).toBe(true);
    expect(new URL(l).searchParams.get("text")).toBe("Oi! Preciso de ajuda na Calculadora de CMV. Sou da loja Açaí & Cia.");
  });
  it("convite pela metade não aparece", () => {
    expect([null, "x", {}, { titulo: "a" }, { titulo: " ", texto: "b" }].map(lerConvite)).toEqual([null, null, null, null, null]);
    expect(lerConvite({ titulo: " Venda mais ", texto: "Fale com a gente." })).toEqual({ titulo: "Venda mais", texto: "Fale com a gente." });
  });
});

describe("faz N dias que você não confere", () => {
  const i = (updated_at: string | null, conferido_em: string | null = null, oculto = false) => ({ updated_at, conferido_em, oculto }) as InsumoRow;
  const agora = new Date("2026-12-30T15:00:00Z");
  it("conta da última vez que mexeu ou confirmou qualquer preço", () => {
    expect(diasSemConferir([i("2026-10-01T12:00:00Z"), i("2026-11-30T12:00:00Z")], agora)).toBe(30);
    expect(diasSemConferir([i("2026-10-01T12:00:00Z", "2026-12-29T12:00:00Z")], agora)).toBe(1);
  });
  it("ingrediente escondido não conta; sem ingrediente, não avisa", () => {
    expect(diasSemConferir([i("2026-10-01T12:00:00Z"), i("2026-12-30T12:00:00Z", null, true)], agora)).toBe(90);
    expect(diasSemConferir([], agora)).toBeNull();
  });
});
