"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CapitalPonto } from "@/types";
import Card from "@/components/ui/Card";
import { COR, EIXO, GRADE, TOOLTIP } from "@/components/ui/grafico";

const ddmm = (d: string) => {
  const p = d.split("-");
  return `${p[2]}/${p[1]}`;
};
const nomes: Record<string, string> = { estrategia: "Estratégia", bh: "Buy & Hold" };

export default function BacktestChart({
  historico,
  historico_bh,
}: {
  historico?: CapitalPonto[];
  historico_bh?: CapitalPonto[];
}) {
  if (!historico || historico.length === 0) {
    return (
      <Card className="flex h-72 items-center justify-center text-center text-sm text-zinc-400">
        O gráfico aparece na primeira consulta (ao vivo). Clique em outro ativo e volte, ou aguarde
        o cache expirar (24h) para ver o gráfico novamente.
      </Card>
    );
  }

  const dados = historico.map((h, i) => ({
    dataFmt: ddmm(h.data),
    estrategia: h.capital,
    bh: historico_bh?.[i]?.capital ?? null,
  }));

  return (
    <Card titulo="Capital: Estratégia vs Buy & Hold">
      <ResponsiveContainer width="100%" height={300}>
        <AreaChart data={dados}>
          <defs>
            <linearGradient id="gEstr" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={COR.principal} stopOpacity={0.3} />
              <stop offset="95%" stopColor={COR.principal} stopOpacity={0} />
            </linearGradient>
            <linearGradient id="gBh" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={COR.referencia} stopOpacity={0.12} />
              <stop offset="95%" stopColor={COR.referencia} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid {...GRADE} />
          <XAxis dataKey="dataFmt" {...EIXO} minTickGap={40} />
          <YAxis {...EIXO} width={48} />
          <Tooltip
            {...TOOLTIP}
            formatter={(v, name) => [`R$${v}`, nomes[String(name)] ?? String(name)]}
          />
          <Legend
            formatter={(v) => (
              <span className="text-xs text-zinc-300">{nomes[String(v)] ?? String(v)}</span>
            )}
          />
          <Area
            type="monotone"
            dataKey="bh"
            stroke={COR.referencia}
            fill="url(#gBh)"
            strokeWidth={2}
          />
          <Area
            type="monotone"
            dataKey="estrategia"
            stroke={COR.principal}
            fill="url(#gEstr)"
            strokeWidth={2}
          />
        </AreaChart>
      </ResponsiveContainer>
    </Card>
  );
}
