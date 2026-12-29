"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

/** Botão de assinar preso no rodapé do celular, depois que o topo some. */
export function BotaoFixo({ texto, href = "/cadastro" }: { texto: string; href?: string }) {
  const [mostrar, setMostrar] = useState(false);

  useEffect(() => {
    const ver = () => setMostrar(window.scrollY > 640);
    ver();
    window.addEventListener("scroll", ver, { passive: true });
    return () => window.removeEventListener("scroll", ver);
  }, []);

  return (
    <div
      className={`fixed inset-x-0 bottom-0 z-40 border-t border-line bg-card/95 p-3 backdrop-blur transition-transform duration-300 md:hidden ${
        mostrar ? "translate-y-0" : "translate-y-full"
      }`}
    >
      <Link
        href={href}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-5 py-3.5 text-base font-bold text-white"
      >
        {texto} <ArrowRight size={18} />
      </Link>
    </div>
  );
}
