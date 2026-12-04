"use client";

import { useEffect, useRef, useState } from "react";
import { brl } from "@/lib/format";

/** Conta de 0 até `valor` quando aparece na tela. */
export function ContadorPreco({ valor, duracao = 1400 }: { valor: number; duracao?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [atual, setAtual] = useState(valor);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let quadro = 0;
    const obs = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      obs.disconnect();
      const inicio = performance.now();
      const passo = (t: number) => {
        const p = Math.min(1, (t - inicio) / duracao);
        const suave = 1 - Math.pow(1 - p, 3);
        setAtual(valor * suave);
        if (p < 1) quadro = requestAnimationFrame(passo);
      };
      setAtual(0);
      quadro = requestAnimationFrame(passo);
    });
    obs.observe(el);
    return () => {
      obs.disconnect();
      cancelAnimationFrame(quadro);
    };
  }, [valor, duracao]);

  return (
    <span ref={ref} className="tabular-nums">
      {brl(atual)}
    </span>
  );
}
