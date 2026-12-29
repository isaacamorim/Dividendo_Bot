/** Barra horizontal a partir do zero, com rótulo e valor em texto. */
export default function Barra({
  rotulo,
  texto,
  valor,
  max,
  cor = "bg-brand-500",
}: {
  rotulo: string;
  texto: string;
  valor: number;
  max: number;
  cor?: string;
}) {
  const largura = max > 0 ? Math.min(100, Math.max(0, (valor / max) * 100)) : 0;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-[13px]">
        <span className="text-zinc-300">{rotulo}</span>
        <span
          className={`whitespace-nowrap font-semibold tabular-nums ${valor < 0 ? "text-down" : "text-zinc-50"}`}
        >
          {texto}
        </span>
      </div>
      <div className="mt-1.5 h-2.5 rounded-r bg-zinc-800" aria-hidden>
        <div className={`h-full rounded-r ${cor}`} style={{ width: `${largura}%` }} />
      </div>
    </div>
  );
}
