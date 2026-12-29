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
import { SinalBadge } from "@/components/ui/Badge";
import Card from "@/components/ui/Card";
import Segmented from "@/components/ui/Segmented";
import { COR, EIXO, GRADE, TOOLTIP } from "@/components/ui/grafico";
import { ErroBloco, Esqueleto, Vazio } from "./Estados";
import { diaMes, diaMesAno, num } from "./formato";

type Dias = "30" | "90" | "365";
const MAX_MUDANCAS = 5;

function mudancas(serie: HistoricoPonto[]) {
  return serie
    .flatMap((p, i) =>
      i > 0 && p.sinal !== serie[i - 1].sinal
        ? [{ data: p.data, de: serie[i - 1].sinal, para: p.sinal, score: p.score }]
        : [],
    )
    .reverse();
}

function Conteudo({ serie }: { serie: HistoricoPonto[] }) {
  if (!serie.length) {
    return (
      <Vazio>
        O bot ainda não avaliou este ativo neste período. As notas são registradas a cada scan dos
        ativos da watchlist.
      </Vazio>
    );
  }
  if (serie.length === 1) {
    return (
      <Vazio>
        Só há uma avaliação até agora: nota {num(serie[0].score, 1)} em{" "}
        {diaMesAno(serie[0].data)}. O gráfico aparece a partir da segunda.
      </Vazio>
    );
  }
  const trocas = mudancas(serie);
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <div className="min-w-0">
        <ResponsiveContainer width="100%" height={240}>
          <LineChart data={serie} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid {...GRADE} />
            <XAxis dataKey="data" {...EIXO} tickFormatter={diaMes} minTickGap={32} />
            <YAxis domain={[0, 10]} ticks={[0, 2, 4, 6, 8, 10]} {...EIXO} width={28} />
            <Tooltip
              {...TOOLTIP}
              labelFormatter={(d) => diaMesAno(String(d))}
              formatter={(v, _n, item) => [
                `${num(Number(v), 1)} (${(item as { payload: HistoricoPonto }).payload.sinal})`,
                "Nota",
              ]}
            />
            <Line
              type="monotone"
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
      </div>
      <section className="min-w-0">
        <h3 className="text-sm font-medium text-zinc-100">Mudanças de sinal</h3>
        {trocas.length ? (
          <ul className="mt-2">
            {trocas.slice(0, MAX_MUDANCAS).map((t) => (
              <li
                key={t.data}
                className="flex items-center gap-2 border-t border-line py-2.5 text-[13px] tabular-nums first:border-t-0"
              >
                <span className="mr-auto text-zinc-300">{diaMesAno(t.data)}</span>
                <SinalBadge sinal={t.de} />
                <span className="text-zinc-400">para</span>
                <SinalBadge sinal={t.para} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-[13px] text-zinc-400">
            O sinal ficou em <SinalBadge sinal={serie[serie.length - 1].sinal} /> durante todo o
            período.
          </p>
        )}
        {trocas.length > MAX_MUDANCAS && (
          <p className="mt-2 text-xs text-zinc-400">
            Mostrando as {MAX_MUDANCAS} mais recentes de {trocas.length}.
          </p>
        )}
      </section>
    </div>
  );
}

export default function EvolucaoNota({ ticker }: { ticker: string }) {
  const [dias, setDias] = useState<Dias>("90");
  const { dados, erro, carregando, tentarDeNovo } = useApi<HistoricoResponse>(
    `/scan/historico/${encodeURIComponent(ticker)}?dias=${dias}`,
  );
  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="eyebrow">Evolução da nota do bot</h3>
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
          <Conteudo serie={dados?.serie ?? []} />
        </div>
      )}
    </Card>
  );
}
