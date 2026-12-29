import { ReactNode } from "react";

export interface Metrica {
  label: string;
  value: ReactNode;
  cor?: string;
}

/** Painel único de números: rótulo em cima, valor embaixo, divisórias finas. */
export default function MetricGrid({
  itens,
  colunas,
  grande = false,
}: {
  itens: Metrica[];
  colunas: string;
  grande?: boolean;
}) {
  return (
    <div className="painel overflow-hidden rounded-brand border border-line bg-surface-2">
      <div className={`-mb-px -mr-px grid ${colunas}`}>
        {itens.map((m) => (
          <div key={m.label} className="min-w-0 border-b border-r border-line px-4 py-4 sm:px-5">
            <div className="eyebrow">{m.label}</div>
            <div
              className={`mt-2 font-semibold tabular-nums leading-tight ${
                grande ? "text-[28px] tracking-tight" : "text-lg"
              } ${m.cor ?? "text-zinc-50"}`}
            >
              {m.value}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
