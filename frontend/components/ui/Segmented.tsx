export default function Segmented<T extends string>({
  valor,
  onChange,
  opcoes,
  rotulo,
  className = "",
}: {
  valor: T;
  onChange: (v: T) => void;
  opcoes: readonly (readonly [T, string])[];
  rotulo: string;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={rotulo}
      className={`flex w-full rounded-lg border border-line bg-surface p-0.5 sm:inline-flex sm:w-auto ${className}`}
    >
      {opcoes.map(([v, texto]) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          aria-pressed={v === valor}
          className={`min-h-[44px] flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors sm:min-h-0 sm:flex-none ${
            v === valor
              ? "bg-zinc-800 text-zinc-50 shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]"
              : "text-zinc-400 hover:text-zinc-100"
          }`}
        >
          {texto}
        </button>
      ))}
    </div>
  );
}
