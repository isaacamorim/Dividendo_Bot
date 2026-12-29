"use client";

import { useState } from "react";

// As logos vêm do CDN público da brapi (ações e boa parte dos FIIs) e não são
// copiadas para o repositório. Sem logo por lá, ficam as iniciais do ticker.
const urlLogo = (t: string) => `https://icons.brapi.dev/icons/${encodeURIComponent(t)}.svg`;

function Logo({ ticker, size }: { ticker: string; size: number }) {
  const [falhou, setFalhou] = useState(false);
  return (
    <span
      aria-hidden
      style={{ width: size, height: size }}
      className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-md bg-zinc-800 text-[10px] font-semibold text-zinc-300"
    >
      {falhou ? (
        ticker.slice(0, 2)
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={urlLogo(ticker)}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFalhou(true)}
        />
      )}
    </span>
  );
}

export default function AtivoLogo({ ticker, size = 24 }: { ticker: string; size?: number }) {
  const t = ticker.trim().toUpperCase().replace(".SA", "");
  return <Logo key={t} ticker={t} size={size} />;
}

/** Logo + código do ativo, para tabelas e cards. */
export function Ticker({ ticker }: { ticker: string }) {
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap align-middle font-semibold text-zinc-50">
      <AtivoLogo ticker={ticker} />
      {ticker}
    </span>
  );
}
