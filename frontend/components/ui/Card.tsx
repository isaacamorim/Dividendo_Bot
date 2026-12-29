import { ReactNode } from "react";

export default function Card({
  titulo,
  direita,
  className = "",
  children,
}: {
  titulo?: ReactNode;
  direita?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`painel rounded-brand border border-line bg-surface-2 p-4 sm:p-5 ${className}`}>
      {(titulo || direita) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          <h3 className="eyebrow">{titulo}</h3>
          {direita}
        </div>
      )}
      {children}
    </div>
  );
}
