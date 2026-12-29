import Link from "next/link";
import { ArrowRight, Lock, TriangleAlert } from "lucide-react";

/** No lugar das etapas 2, 3 e 4 enquanto os ingredientes não terminam. */
export function EtapaFechada() {
  return (
    <div className="mx-auto mt-6 max-w-md rounded-2xl border border-line bg-card p-8 text-center">
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-line/70 text-muted">
        <Lock size={22} />
      </span>
      <h1 className="mt-4 text-xl font-extrabold text-brand-deep">Termine os ingredientes primeiro</h1>
      <p className="mt-2 text-sm text-muted">
        Esta parte abre quando você conferir o preço de tudo o que usa. Assim o preço dos copos sai com os seus
        números, não com os de exemplo.
      </p>
      <Link
        href="/insumos"
        className="mt-5 flex items-center justify-center gap-2 rounded-xl bg-brand px-5 py-3 font-bold text-white hover:bg-brand-vivid"
      >
        Ir para os ingredientes <ArrowRight size={18} />
      </Link>
    </div>
  );
}

/** Porta de entrada da revisão, para quem está no celular e não vê o menu. */
export function FaixaRevisar({ quantos }: { quantos: number }) {
  return (
    <div className="mb-6 flex items-start gap-3 rounded-2xl border border-warn/30 bg-warn-soft p-4">
      <TriangleAlert size={18} className="mt-0.5 shrink-0 text-warn" />
      <p className="text-sm text-ink">
        {quantos === 1 ? "Uma coisa parece errada" : `${quantos} coisas parecem erradas`} no seu cadastro.{" "}
        <Link href="/revisar" className="font-semibold text-brand underline">
          Revisar
        </Link>
      </p>
    </div>
  );
}

/** Conta antiga: nada fecha, só avisa quantos preços ainda são de exemplo. */
export function FaixaExemplos({ quantos }: { quantos: number }) {
  return (
    <div className="mb-6 flex items-start gap-3 rounded-2xl border border-warn/30 bg-warn-soft p-4">
      <TriangleAlert size={18} className="mt-0.5 shrink-0 text-warn" />
      <p className="text-sm text-ink">
        Você tem <strong>{quantos === 1 ? "1 preço de exemplo" : `${quantos} preços de exemplo`}</strong>.{" "}
        <Link href="/insumos" className="font-semibold text-brand underline">
          Confira
        </Link>{" "}
        para o seu preço ficar certo.
      </p>
    </div>
  );
}
