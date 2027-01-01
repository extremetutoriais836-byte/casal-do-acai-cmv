import { MessageCircle } from "lucide-react";
import { Card } from "@/components/ui";
import type { LojaComRecusa } from "@/lib/recusas";

/** "Cartão que não passou": quem tentou assinar e não conseguiu, e por quê. */
export function AdminRecusas({ lojas }: { /** null = não deu para ler. */ lojas: LojaComRecusa[] | null }) {
  return (
    <Card className="mb-8">
      <h2 className="text-sm font-bold text-ink">
        Cartão que não passou {lojas && lojas.length > 0 && <span className="text-muted">({lojas.length})</span>}
      </h2>
      <p className="mt-1 max-w-xl text-xs text-muted">
        Lojas que tentaram assinar e ainda estão sem assinatura. Some daqui quando o cartão passa. Nunca peça os dados do
        cartão no WhatsApp.
      </p>
      {lojas === null ? (
        <p className="mt-4 text-sm text-loss">Não deu para montar esta lista agora. Atualize a página.</p>
      ) : lojas.length === 0 ? (
        <p className="mt-4 text-sm text-muted">Ninguém com problema no cartão.</p>
      ) : (
        <ul className="mt-4 divide-y divide-line">
          {lojas.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
              <div className="min-w-0 flex-1 basis-64">
                <p className="break-words text-sm font-semibold text-ink">{l.nome}</p>
                <p className="mt-0.5 text-xs text-muted">
                  {l.vezes === 1 ? "1 tentativa" : `${l.vezes} tentativas`} ·{" "}
                  {new Date(l.em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                </p>
                <p className="mt-1 break-words text-sm text-ink">{l.motivo ?? "Motivo não guardado: foi antes desta lista existir."}</p>
                <p className="mt-0.5 text-xs text-muted">{l.fazer}</p>
              </div>
              {l.link ? (
                <a
                  href={l.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white hover:bg-brand-vivid"
                >
                  <MessageCircle size={14} /> Chamar agora
                </a>
              ) : (
                <span className="shrink-0 text-xs font-medium text-muted">sem WhatsApp</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
