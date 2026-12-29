import { ReactNode } from "react";
import Button from "@/components/ui/Button";
import Icon from "@/components/ui/Icon";

/** Espaço reservado enquanto um bloco carrega. */
export function Esqueleto({ texto, altura = "h-64" }: { texto: string; altura?: string }) {
  return (
    <div role="status">
      <span className="sr-only">{texto}</span>
      <div className={`skeleton ${altura}`} />
    </div>
  );
}

export function Vazio({ children }: { children: ReactNode }) {
  return (
    <p className="mx-auto max-w-md py-8 text-center text-sm text-zinc-400">{children}</p>
  );
}

export function ErroBloco({ texto, onTentar }: { texto: string; onTentar: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 py-8 text-center">
      <p className="max-w-md text-sm text-zinc-300">{texto}</p>
      <Button icon="refresh" onClick={onTentar}>
        Tentar de novo
      </Button>
    </div>
  );
}

export function Avisos({ avisos }: { avisos: string[] | null | undefined }) {
  if (!avisos?.length) return null;
  return (
    <ul className="space-y-1.5 rounded-md border border-line bg-surface px-3 py-2.5 text-[13px] text-zinc-300">
      {avisos.map((a) => (
        <li key={a} className="flex items-start gap-2">
          <Icon name="info" className="mt-0.5 text-zinc-400" />
          {a}
        </li>
      ))}
    </ul>
  );
}
