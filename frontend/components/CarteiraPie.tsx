"use client";

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { Posicao } from "@/types";
import Badge from "@/components/ui/Badge";
import Card from "@/components/ui/Card";
import Icon from "@/components/ui/Icon";
import { CATEGORIAS, TOOLTIP } from "@/components/ui/grafico";

export default function CarteiraPie({ posicoes }: { posicoes: Posicao[] }) {
  const total = posicoes.reduce((s, p) => s + p.investido, 0);
  const dados = posicoes.map((p) => ({ name: p.ticker, value: p.investido }));
  const pcts = posicoes.map((p) => ({
    ticker: p.ticker,
    pct: total ? (p.investido / total) * 100 : 0,
  }));
  const concentrado = pcts.some((d) => d.pct > 30);

  return (
    <Card
      titulo="Composição da carteira"
      direita={
        concentrado && (
          <Badge tom="wait">
            <Icon name="alert" size={12} /> Concentração
          </Badge>
        )
      }
    >
      <ResponsiveContainer width="100%" height={220}>
        <PieChart>
          <Pie
            data={dados}
            dataKey="value"
            nameKey="name"
            cx="50%"
            cy="50%"
            innerRadius={56}
            outerRadius={88}
            stroke="rgb(var(--surface-2))"
            strokeWidth={2}
          >
            {dados.map((_, i) => (
              <Cell key={i} fill={CATEGORIAS[i % CATEGORIAS.length]} />
            ))}
          </Pie>
          <Tooltip formatter={(v) => `R$${v}`} {...TOOLTIP} />
        </PieChart>
      </ResponsiveContainer>
      <ul className="mt-3 space-y-2 text-[13px]">
        {pcts.map((d, i) => (
          <li key={d.ticker} className="flex items-center gap-2">
            <span
              className="inline-block h-2 w-2 rounded-full"
              style={{ background: CATEGORIAS[i % CATEGORIAS.length] }}
            />
            <span className="text-zinc-200">{d.ticker}</span>
            <span className={`ml-auto tabular-nums ${d.pct > 30 ? "text-wait" : "text-zinc-400"}`}>
              {d.pct.toFixed(1)}%
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
