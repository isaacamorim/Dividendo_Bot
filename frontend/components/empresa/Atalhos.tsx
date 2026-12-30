"use client";

import { useEffect, useRef, useState } from "react";

/** Rola até uma parte da página sem mexer no endereço, para o botão voltar do navegador
 *  continuar saindo da página de uma vez. */
export function irPara(id: string) {
  document.getElementById(id)?.scrollIntoView();
  // O foco vai ao título, para o teclado e o leitor de tela continuarem dali.
  document.getElementById(`${id}-titulo`)?.focus({ preventScroll: true });
}

// Altura da barra do topo mais a dos atalhos, com folga.
const LINHA_DE_LEITURA = 150;

/** Atalhos fixos sob a barra do topo, com a parte atual marcada. */
export default function Atalhos({ itens }: { itens: [id: string, rotulo: string][] }) {
  const [atual, setAtual] = useState<string | null>(null);
  const nav = useRef<HTMLElement>(null);
  const ids = itens.map(([id]) => id).join(" ");

  useEffect(() => {
    const lista = ids.split(" ");
    const medir = () => {
      const noFim =
        window.scrollY > 0 &&
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      const passou = lista.filter((id) => {
        const el = document.getElementById(id);
        return el != null && el.getBoundingClientRect().top <= LINHA_DE_LEITURA;
      });
      setAtual((noFim ? lista[lista.length - 1] : passou[passou.length - 1]) ?? null);
    };
    medir();
    window.addEventListener("scroll", medir, { passive: true });
    return () => window.removeEventListener("scroll", medir);
  }, [ids]);

  // No celular a faixa rola para o lado: mantém a parte atual à vista.
  useEffect(() => {
    const faixa = nav.current;
    const botao = faixa?.querySelector<HTMLElement>("[aria-current]");
    if (faixa && botao) {
      faixa.scrollTo({ left: botao.offsetLeft - (faixa.clientWidth - botao.offsetWidth) / 2 });
    }
  }, [atual]);

  return (
    <nav
      ref={nav}
      aria-label="Partes da página"
      className="sticky top-14 z-30 -mx-4 flex overflow-x-auto border-b border-line bg-surface px-2 [scrollbar-width:none] sm:-mx-6 sm:px-4 [&::-webkit-scrollbar]:hidden"
    >
      {itens.map(([id, rotulo]) => (
        <button
          key={id}
          type="button"
          aria-current={id === atual ? "location" : undefined}
          onClick={() => irPara(id)}
          className={`min-h-[44px] shrink-0 whitespace-nowrap border-b-2 px-3 text-[13px] font-medium transition-colors focus-visible:-outline-offset-2 ${
            id === atual
              ? "border-brand-500 text-zinc-50"
              : "border-transparent text-zinc-400 hover:text-zinc-100"
          }`}
        >
          {rotulo}
        </button>
      ))}
    </nav>
  );
}
