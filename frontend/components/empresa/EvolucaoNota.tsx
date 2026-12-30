"use client";

import { useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { HistoricoPonto, HistoricoResponse } from "@/types";
import { useApi } from "@/hooks/useApi";
import { nomeSinal, SinalBadge } from "@/components/ui/Badge";
import Card from "@/components/ui/Card";
import Segmented from "@/components/ui/Segmented";
import { COR, EIXO, GRADE, TOOLTIP } from "@/components/ui/grafico";
import { ErroBloco, Esqueleto } from "./Estados";
import { diaMes, diaMesAno, num } from "./formato";

type Dias = "30" | "90" | "365";

const SINAIS = [
  ["BUY", "bg-up"],
  ["HOLD", "bg-wait"],
  ["SELL", "bg-down"],
] as const;

/** Um traço por avaliação, na cor do sinal daquele dia. */
function FaixaSinais({ serie }: { serie: HistoricoPonto[] }) {
  const trocas = serie.filter((p, i) => i > 0 && p.sinal !== serie[i - 1].sinal).length;
  return (
    <section className="mt-4">
      <h4 className="text-sm font-medium text-zinc-100">Sinal em cada avaliação</h4>
      <div aria-hidden className="ml-7 mr-2 mt-2 flex h-5 overflow-hidden rounded">
        {serie.map((p) => (
          <span
            key={p.data}
            title={`${diaMesAno(p.data)}: ${nomeSinal(p.sinal)}`}
            className={`flex-1 ${SINAIS.find(([s]) => s === p.sinal)?.[1] ?? "bg-zinc-600"}`}
          />
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] tabular-nums text-zinc-300">
        {SINAIS.map(([s]) => ({ s, n: serie.filter((p) => p.sinal === s).length }))
          .filter(({ n }) => n > 0)
          .map(({ s, n }) => (
            <li key={s} className="flex items-center gap-2">
              <SinalBadge sinal={s} /> {n} de {serie.length}
            </li>
          ))}
        <li className="text-zinc-400">
          {trocas === 0
            ? "O sinal não mudou no período."
            : `O sinal mudou ${trocas} ${trocas === 1 ? "vez" : "vezes"}.`}
        </li>
      </ul>
    </section>
  );
}

const textoCls = "text-sm leading-relaxed text-zinc-400";

function Conteudo({ serie, agora }: { serie: HistoricoPonto[]; agora: boolean }) {
  if (!serie.length) {
    return (
      <p className={textoCls}>
        {agora
          ? "Ainda não há histórico: a nota do topo da página foi calculada agora."
          : "O bot não avaliou este ativo neste período."}{" "}
        As notas são registradas a cada scan dos ativos da watchlist.
      </p>
    );
  }
  if (serie.length === 1) {
    return (
      <p className={textoCls}>
        Só há uma avaliação até agora: nota {num(serie[0].score, 1)} em {diaMesAno(serie[0].data)}.
        O gráfico aparece a partir da segunda.
      </p>
    );
  }
  return (
    <>
      <ResponsiveContainer width="100%" height={220}>
        <LineChart
          data={serie}
          aria-label="Nota do bot em cada avaliação"
          margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
        >
          <CartesianGrid {...GRADE} />
          <XAxis dataKey="data" {...EIXO} tickFormatter={diaMes} minTickGap={32} />
          <YAxis domain={[0, 10]} ticks={[0, 2, 4, 6, 8, 10]} {...EIXO} width={28} />
          <Tooltip
            {...TOOLTIP}
            labelFormatter={(d) => diaMesAno(String(d))}
            formatter={(v, _n, item) => [
              `${num(Number(v), 1)} (${nomeSinal((item as { payload: HistoricoPonto }).payload.sinal)})`,
              "Nota",
            ]}
          />
          <Line
            type="linear"
            dataKey="score"
            stroke={COR.principal}
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4 }}
            connectNulls
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
      <FaixaSinais serie={serie} />
    </>
  );
}

export default function EvolucaoNota({
  ticker,
  agora,
}: {
  ticker: string;
  /** A nota do topo foi calculada na hora, fora do histórico. */
  agora: boolean;
}) {
  const [dias, setDias] = useState<Dias>("90");
  const { dados, erro, carregando, tentarDeNovo } = useApi<HistoricoResponse>(
    `/scan/historico/${encodeURIComponent(ticker)}?dias=${dias}`,
  );
  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="eyebrow">Evolução da nota</h3>
        <Segmented
          rotulo="Período da nota"
          valor={dias}
          onChange={setDias}
          opcoes={[
            ["30", "30 dias"],
            ["90", "90 dias"],
            ["365", "1 ano"],
          ]}
        />
      </div>
      {erro === "falha" ? (
        <ErroBloco
          texto="Não conseguimos carregar o histórico de notas agora."
          onTentar={tentarDeNovo}
        />
      ) : carregando && !dados ? (
        <Esqueleto texto="Carregando histórico de notas..." altura="h-60" />
      ) : (
        <div
          aria-busy={carregando}
          className={`transition-opacity ${carregando ? "opacity-50" : ""}`}
        >
          <Conteudo serie={dados?.serie ?? []} agora={agora} />
        </div>
      )}
    </Card>
  );
}
