"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Faz o bloco surgir quando entra na tela. Quem pediu menos movimento no
 * sistema (prefers-reduced-motion) vê tudo já no lugar.
 */
export function Revelar({
  children,
  atraso = 0,
  className = "",
}: {
  children: React.ReactNode;
  /** Atraso em ms — para blocos lado a lado entrarem em sequência. */
  atraso?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visivel, setVisivel] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) {
      const t = setTimeout(() => setVisivel(true), 0);
      return () => clearTimeout(t);
    }
    const obs = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setVisivel(true);
          obs.disconnect();
        }
      },
      { threshold: 0.15, rootMargin: "0px 0px -40px 0px" }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={`${visivel ? "revelado" : "revelar"} ${className}`}
      style={atraso ? { transitionDelay: `${atraso}ms` } : undefined}
    >
      {children}
    </div>
  );
}
