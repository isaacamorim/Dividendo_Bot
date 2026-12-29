/** Escolha única em botões que quebram linha, para quando não cabem num Segmented. */
export default function Escolha<T extends string>({
  rotulo,
  valor,
  onChange,
  opcoes,
}: {
  rotulo: string;
  valor: T;
  onChange: (v: T) => void;
  opcoes: readonly (readonly [T, string])[];
}) {
  return (
    <div role="group" aria-label={rotulo} className="flex flex-wrap gap-2">
      {opcoes.map(([v, texto]) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === valor}
          onClick={() => onChange(v)}
          className={`min-h-[44px] rounded-md border px-3 text-xs font-medium transition-colors sm:h-8 sm:min-h-0 ${
            v === valor
              ? "border-zinc-600 bg-zinc-800 text-zinc-50"
              : "border-line text-zinc-400 hover:text-zinc-100"
          }`}
        >
          {texto}
        </button>
      ))}
    </div>
  );
}
