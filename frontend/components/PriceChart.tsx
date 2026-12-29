"use client";

import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { HistoricoPonto } from "@/types";
import Card from "@/components/ui/Card";
import { COR, EIXO, GRADE, TOOLTIP } from "@/components/ui/grafico";

const ddmm = (d: string) => {
  const p = d.split("-");
  return `${p[2]}/${p[1]}`;
};

const nomes: Record<string, string> = { preco: "Preço", preco_justo: "Preço Justo" };

export default function PriceChart({ serie }: { serie: HistoricoPonto[] }) {
  if (serie.length <= 1) {
    return (
      <Card className="flex h-72 items-center justify-center text-center text-sm text-zinc-400">
        Mais dados disponíveis após alguns dias de execução
      </Card>
    );
  }

  const dados = serie.map((p) => ({ ...p, dataFmt: ddmm(p.data) }));

  return (
    <Card titulo="Preço vs Preço Justo">
      <ResponsiveContainer width="100%" height={260}>
        <LineChart data={dados}>
          <CartesianGrid {...GRADE} />
          <XAxis dataKey="dataFmt" {...EIXO} minTickGap={24} />
          <YAxis {...EIXO} width={40} />
          <Tooltip
            {...TOOLTIP}
            formatter={(value, name, item) =>
              name === "preco"
                ? [
                    `R$${value} (upside ${
                      (item as { payload: { upside: number | null } }).payload.upside ?? "—"
                    }%)`,
                    "Preço",
                  ]
                : [`R$${value}`, "Preço Justo"]
            }
          />
          <Legend
            formatter={(v: string) => (
              <span className="text-xs text-zinc-300">{nomes[v] ?? v}</span>
            )}
          />
          <Line
            type="monotone"
            dataKey="preco"
            stroke={COR.principal}
            strokeWidth={2}
            dot={{ r: 2 }}
          />
          <Line
            type="monotone"
            dataKey="preco_justo"
            stroke={COR.referencia}
            strokeWidth={2}
            strokeDasharray="5 5"
            dot={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </Card>
  );
}
