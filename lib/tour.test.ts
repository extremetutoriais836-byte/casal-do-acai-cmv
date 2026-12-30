import { describe, it, expect } from "vitest";
import { ALTURA_BALAO, PASSOS_TOUR, passosDoTour, posicionar } from "./tour";

describe("tour guiado", () => {
  it("passos: começa na boas-vindas, segue a ordem do app e termina no menu", () => {
    expect(PASSOS_TOUR[0].alvos).toHaveLength(0);
    const rotas = PASSOS_TOUR.map((p) => p.rota).filter(Boolean);
    expect(rotas).toEqual(["/insumos", "/fichas", "/custos-fixos", "/dashboard"]);
    expect(PASSOS_TOUR.at(-1)!.alvos.map((a) => a.id)).toEqual(["menu-consultar", "menu-mobile"]);
  });

  it("em duas partes: para nos ingredientes e continua de onde parou, sem pular passo", () => {
    const inicio = passosDoTour("inicio");
    const depois = passosDoTour("depois");
    expect(inicio.map((p) => p.rota)).toEqual([null, "/insumos"]);
    expect(depois[0].rota).toBe("/fichas");
    expect(inicio.length + depois.length).toBe(PASSOS_TOUR.length);
    expect(passosDoTour("completo")).toHaveLength(PASSOS_TOUR.length);
  });

  it("sem alvo: balão no centro, sem seta", () => {
    const p = posicionar(null, 390, 844);
    expect(p.lado).toBe("centro");
    expect(p.seta).toBeNull();
    expect(p.balao.width).toBe(358);
  });

  it("alvo no alto da tela: balão embaixo, seta apontando para cima, dentro da tela", () => {
    const p = posicionar({ top: 120, left: 16, width: 358, height: 160 }, 390, 844);
    expect(p.lado).toBe("abaixo");
    expect(p.seta?.aponta).toBe("cima");
    expect(p.balao.top).toBeGreaterThan(120 + 160);
    expect(p.balao.left).toBeGreaterThanOrEqual(16);
    expect(p.balao.left + p.balao.width).toBeLessThanOrEqual(390 - 16);
  });

  it("alvo embaixo da tela: balão em cima, seta apontando para baixo", () => {
    const p = posicionar({ top: 640, left: 16, width: 358, height: 120 }, 390, 844);
    expect(p.lado).toBe("acima");
    expect(p.seta?.aponta).toBe("baixo");
    expect(p.balao.bottom).toBe(844 - (640 - 8) + 52);
  });

  it("alvo alto demais: destaca só o topo, e o balão cabe embaixo", () => {
    const p = posicionar({ top: 80, left: 16, width: 358, height: 1400 }, 390, 844);
    expect(p.destaque.height).toBeLessThan(844 * 0.5);
    expect(p.lado).toBe("abaixo");
    expect(p.balao.top! + ALTURA_BALAO).toBeLessThanOrEqual(844);
  });

  it("alvo estreito na borda (botão do menu): seta não sai da tela", () => {
    const p = posicionar({ top: 12, left: 340, width: 36, height: 36 }, 390, 844);
    expect(p.seta!.x).toBeLessThanOrEqual(390 - 28);
    expect(p.balao.left + p.balao.width).toBeLessThanOrEqual(390 - 16);
  });
});
