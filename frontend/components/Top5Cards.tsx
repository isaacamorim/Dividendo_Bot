import { AtivoResult } from "@/types";
import { BotaoDetalhes, TickerLink } from "@/components/empresa/LinkEmpresa";
import { SinalBadge } from "@/components/ui/Badge";
import Card from "@/components/ui/Card";

export default function Top5Cards({ resultados }: { resultados: AtivoResult[] }) {
  const top = [...resultados].sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 5);

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
      {top.map((r) => (
        <Card key={r.ticker} className="tabular-nums sm:!p-4">
          <div className="flex items-center justify-between gap-2">
            <TickerLink ticker={r.ticker} />
            <SinalBadge sinal={r.sinal} />
          </div>
          <div className="mt-2 truncate text-xs text-zinc-400" title={r.setor_perfil}>
            {r.setor_perfil}
          </div>
          <div className="mt-3 text-[28px] font-semibold leading-none tracking-tight text-zinc-50">
            {r.score?.toFixed(1) ?? "—"}
          </div>
          <div className="mt-3 text-xs text-zinc-300">
            DY {r.dy?.toFixed(1) ?? "—"}% · upside{" "}
            {r.upside == null ? "—" : `${r.upside > 0 ? "+" : ""}${r.upside.toFixed(0)}%`}
          </div>
          <div className="mt-0.5 text-xs text-zinc-400">
            div/ano R${r.div_estimado?.toFixed(2) ?? "—"}
          </div>
          <BotaoDetalhes ticker={r.ticker} className="mt-4 w-full" />
        </Card>
      ))}
    </div>
  );
}
