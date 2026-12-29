// Marca do Dividend Bot: barras em cápsula crescentes e uma moeda (o provento).
export function LogoMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden className="shrink-0">
      <defs>
        <linearGradient id="marca" x1="0" y1="0" x2="0" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#3B82F6" />
          <stop offset="55%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#1D4ED8" />
        </linearGradient>
      </defs>
      <g fill="url(#marca)">
        <circle cx="13" cy="13" r="7" />
        <rect x="6" y="28" width="6" height="14" rx="3" />
        <rect x="16" y="25" width="6" height="17" rx="3" />
        <rect x="26" y="16" width="6" height="26" rx="3" />
        <rect x="36" y="6" width="6" height="36" rx="3" />
      </g>
    </svg>
  );
}

export default function BrandLogo() {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark />
      <span className="whitespace-nowrap text-[0.82rem] uppercase leading-none tracking-[0.02em] text-zinc-100">
        <span className="font-semibold">Dividend</span> <span className="font-medium">Bot</span>
      </span>
    </span>
  );
}
