"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { HistoricoPonto } from "@/types";
import { nomeSinal } from "@/components/ui/Badge";
import Card from "@/components/ui/Card";
import { COR, EIXO, GRADE, TOOLTIP } from "@/components/ui/grafico";

const ddmm = (d: string) => {
  const p = d.split("-");
  return `${p[2]}/${p[1]}`;
};

export default function ScoreChart({ serie }: { serie: HistoricoPonto[] }) {
  if (serie.length <= 1) {
    return (
      <Card className="flex h-72 items-center justify-center text-center text-sm text-zinc-400">
        Mais dados disponíveis após alguns dias de execução
      </Card>
    );
  }

  const dados = serie.map((p) => ({ ...p, dataFmt: ddmm(p.data) }));

  return (
    <Card titulo="Score no tempo">
      <ResponsiveContainer width="100%" height={260}>
        <LineChart data={dados}>
          <CartesianGrid {...GRADE} />
          <XAxis dataKey="dataFmt" {...EIXO} minTickGap={24} />
          <YAxis domain={[0, 10]} {...EIXO} width={40} />
          <Tooltip
            {...TOOLTIP}
            formatter={(value, _name, item) => [
              `${value} (${nomeSinal((item as { payload: { sinal: string } }).payload.sinal)})`,
              "Score",
            ]}
          />
          <Line
            type="monotone"
            dataKey="score"
            stroke={COR.principal}
            strokeWidth={2}
            dot={{ r: 2 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </Card>
  );
}
