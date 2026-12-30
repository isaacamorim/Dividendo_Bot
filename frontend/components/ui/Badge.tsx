import { ReactNode } from "react";

const TONS = {
  up: "bg-up/10 text-up",
  down: "bg-down/10 text-down",
  wait: "bg-wait/10 text-wait",
  brand: "bg-brand-600/15 text-brand-300",
  neutral: "bg-zinc-800 text-zinc-300",
};
export type Tom = keyof typeof TONS;

export default function Badge({ tom = "neutral", children }: { tom?: Tom; children: ReactNode }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[4px] px-1.5 py-1 text-[11px] font-medium leading-none ${TONS[tom]}`}
    >
      {children}
    </span>
  );
}

/** Como o sinal aparece na tela. Os códigos em inglês são os da API e do banco. */
const SINAIS: Record<string, string> = { BUY: "Positivo", HOLD: "Neutro", SELL: "Negativo" };
export const nomeSinal = (sinal: string) => SINAIS[sinal] ?? sinal;

export function SinalBadge({ sinal }: { sinal: string }) {
  return (
    <Badge tom={sinal === "BUY" ? "up" : sinal === "SELL" ? "down" : "wait"}>
      {nomeSinal(sinal)}
    </Badge>
  );
}
