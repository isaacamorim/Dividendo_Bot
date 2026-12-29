import { ReactNode } from "react";
import Link from "next/link";
import BrandLogo from "@/components/BrandLogo";
import { botaoCls } from "@/components/ui/Button";
import Icon from "@/components/ui/Icon";

/** Estrutura das telas do painel: barra da marca no topo, título e conteúdo.
 *  A barra não usa blur de propósito: ele prenderia as gavetas (position: fixed). */
export default function Shell({
  titulo,
  sub,
  acoes,
  barra,
  children,
}: {
  titulo: string;
  sub?: ReactNode;
  acoes?: ReactNode;
  barra?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <header className="sticky top-0 z-40 border-b border-line bg-surface">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4 sm:px-6 lg:gap-8">
          <Link href="/dashboard" className="flex min-h-[44px] items-center">
            <BrandLogo />
          </Link>
          {barra ?? (
            <Link href="/dashboard" className={`${botaoCls({ variant: "ghost" })} -mr-2 ml-auto`}>
              <Icon name="arrow-left" /> Dashboard
            </Link>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-6 px-4 pb-16 pt-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight text-zinc-50">{titulo}</h1>
            {sub}
          </div>
          {acoes}
        </div>
        {children}
      </main>
    </>
  );
}
