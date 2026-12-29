import Link from "next/link";
import { Ticker } from "@/components/AtivoLogo";
import { botaoCls } from "@/components/ui/Button";

export const urlEmpresa = (ticker: string) => `/dashboard/empresa/${encodeURIComponent(ticker)}`;

// prefetch desligado: as listas têm dezenas de ativos na tela ao mesmo tempo.

/** Logo + código que levam à página de detalhes. */
export function TickerLink({ ticker }: { ticker: string }) {
  return (
    <Link
      href={urlEmpresa(ticker)}
      prefetch={false}
      aria-label={`Ver detalhes de ${ticker}`}
      className="inline-flex min-h-[44px] items-center rounded-md align-middle underline-offset-4 hover:underline sm:min-h-0"
    >
      <Ticker ticker={ticker} />
    </Link>
  );
}

export function BotaoDetalhes({ ticker, className = "" }: { ticker: string; className?: string }) {
  return (
    <Link
      href={urlEmpresa(ticker)}
      prefetch={false}
      aria-label={`Detalhes de ${ticker}`}
      className={`${botaoCls()} ${className}`}
    >
      Detalhes
    </Link>
  );
}
