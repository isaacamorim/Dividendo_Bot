"use client";

/** Leva a uma parte da página. Rola sem mexer no endereço, para o botão voltar do
 *  navegador continuar saindo da página de uma vez. */
export default function Atalhos({ itens }: { itens: [id: string, rotulo: string][] }) {
  return (
    <nav aria-label="Partes da página" className="flex flex-wrap gap-2">
      {itens.map(([id, rotulo]) => (
        <button
          key={id}
          type="button"
          onClick={() => {
            const alvo = document.getElementById(id);
            alvo?.scrollIntoView();
            alvo?.focus({ preventScroll: true });
          }}
          className="min-h-[44px] rounded-md border border-line bg-surface-2 px-3 text-xs font-medium text-zinc-300 transition-colors hover:border-zinc-600 hover:text-zinc-50 sm:h-8 sm:min-h-0"
        >
          {rotulo}
        </button>
      ))}
    </nav>
  );
}
