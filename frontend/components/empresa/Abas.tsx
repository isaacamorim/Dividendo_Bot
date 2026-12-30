"use client";

import { KeyboardEvent, useEffect, useRef } from "react";

/** Abas numa linha só; no celular a linha rola para o lado. Setas trocam de aba. */
export default function Abas<T extends string>({
  rotulo,
  valor,
  onChange,
  opcoes,
  painel,
}: {
  rotulo: string;
  valor: T;
  onChange: (v: T) => void;
  opcoes: readonly (readonly [T, string])[];
  /** id do conteúdo que as abas controlam. */
  painel: string;
}) {
  const lista = useRef<HTMLDivElement>(null);

  // Mantém a aba ativa à vista quando a linha rola.
  useEffect(() => {
    const faixa = lista.current;
    const ativa = faixa?.querySelector<HTMLElement>("[aria-selected=true]");
    if (faixa && ativa) {
      faixa.scrollTo({ left: ativa.offsetLeft - (faixa.clientWidth - ativa.offsetWidth) / 2 });
    }
  }, [valor]);

  const teclar = (e: KeyboardEvent) => {
    const passo = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!passo) return;
    e.preventDefault();
    const i = opcoes.findIndex(([v]) => v === valor);
    const [nova] = opcoes[(i + passo + opcoes.length) % opcoes.length];
    onChange(nova);
    document.getElementById(`${painel}-aba-${nova}`)?.focus({ preventScroll: true });
  };

  return (
    <div
      ref={lista}
      role="tablist"
      aria-label={rotulo}
      onKeyDown={teclar}
      className="relative -mx-4 flex overflow-x-auto border-b border-line px-2 [scrollbar-width:none] sm:-mx-5 sm:px-3 [&::-webkit-scrollbar]:hidden"
    >
      {opcoes.map(([v, texto]) => (
        <button
          key={v}
          id={`${painel}-aba-${v}`}
          type="button"
          role="tab"
          aria-selected={v === valor}
          aria-controls={painel}
          tabIndex={v === valor ? 0 : -1}
          onClick={() => onChange(v)}
          className={`min-h-[44px] shrink-0 whitespace-nowrap border-b-2 px-3 text-[13px] font-medium transition-colors focus-visible:-outline-offset-2 ${
            v === valor
              ? "border-brand-500 text-zinc-50"
              : "border-transparent text-zinc-400 hover:text-zinc-100"
          }`}
        >
          {texto}
        </button>
      ))}
    </div>
  );
}
