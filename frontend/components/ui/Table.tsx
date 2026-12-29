import { ReactNode } from "react";

export const thCls = "eyebrow whitespace-nowrap px-2 py-3 text-left xl:px-3";
export const trCls = "border-t border-line hover:bg-zinc-800/50";

/** Tabela em painel; em telas estreitas rola dentro do painel, nunca na página. */
export default function Table({
  colunas,
  className = "",
  children,
}: {
  colunas: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`painel overflow-x-auto rounded-brand border border-line bg-surface-2 ${className}`}
    >
      <table className="w-full text-[13px]">
        <thead>
          <tr>
            {Array.isArray(colunas) && typeof colunas[0] === "string"
              ? colunas.map((c) => (
                  <th key={c} className={thCls}>
                    {c}
                  </th>
                ))
              : colunas}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
