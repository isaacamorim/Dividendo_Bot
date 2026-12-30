"use client";

import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ComparacaoResponse, PeriodoComparacao } from "@/types/empresa";
import { useApi } from "@/hooks/useApi";
import Card from "@/components/ui/Card";
import Segmented from "@/components/ui/Segmented";
import { CATEGORIAS, COR, EIXO, GRADE, TOOLTIP } from "@/components/ui/grafico";
import { Avisos, ErroBloco, Esqueleto, Vazio } from "./Estados";
import { brl, compacto, corVar, diaMesAno, mesAno, pctSinal } from "./formato";

const APLICADO = 1000;

// Cada índice tem cor e traço fixos. O traço importa: com tantas linhas, só a cor não
// basta para quem é daltônico.
const ESTILO: Record<string, { cor: string; traco?: string }> = {
  CDI: { cor: CATEGORIAS[1] },
  IPCA: { cor: CATEGORIAS[2] },
  IBOV: { cor: COR.referencia, traco: "5 4" },
  IFIX: { cor: CATEGORIAS[6], traco: "5 4" },
  IDIV: { cor: CATEGORIAS[3], traco: "9 4" },
  SMLL: { cor: CATEGORIAS[4], traco: "2 3" },
  SP500: { cor: CATEGORIAS[5], traco: "2 3" },
  BRENT: { cor: CATEGORIAS[7], traco: "9 3 2 3" },
};
const SEM_ESTILO = { cor: COR.referencia, traco: "2 3" };

const Amostra = ({ cor, traco }: { cor: string; traco?: string }) => (
  <svg width={20} height={8} aria-hidden className="shrink-0">
    <line x1={0} x2={20} y1={4} y2={4} stroke={cor} strokeWidth={2} strokeDasharray={traco} />
  </svg>
);

/** A resposta em uma frase, antes do gráfico. */
function Resumo({ d }: { d: ComparacaoResponse }) {
  const [empresa, ...outras] = d.series;
  if (empresa.valor_final_1000 == null) return null;
  const citadas = ["CDI", "IPCA"].flatMap((c) =>
    outras.filter((s) => s.codigo === c && s.valor_final_1000 != null),
  );
  return (
    <p className="text-sm leading-relaxed text-zinc-300">
      R$ 1.000 em {empresa.nome} teriam virado{" "}
      <strong className="text-base font-semibold text-zinc-50">
        {brl(empresa.valor_final_1000)}
      </strong>
      .
      {citadas.map((s) => (
        <span key={s.codigo}>
          {" "}
          {s.codigo === "CDI" ? "No CDI" : "Só acompanhando a inflação"}, {brl(s.valor_final_1000)}.
        </span>
      ))}
    </p>
  );
}

function Conteudo({ d, fii }: { d: ComparacaoResponse; fii: boolean }) {
  const empresa = d.series[0].codigo;
  const [ligadas, setLigadas] = useState<string[]>(["CDI", "IPCA", fii ? "IFIX" : "IBOV"]);

  const series = d.series.map((s, i) => ({
    ...s,
    final: s.valor_final_1000,
    visivel: i === 0 || ligadas.includes(s.codigo),
    ...(i === 0 ? { cor: COR.principal, traco: undefined } : (ESTILO[s.codigo] ?? SEM_ESTILO)),
  }));

  // Em R$: quanto valeriam os R$ 1.000 em cada data. As séries têm as mesmas datas.
  const dados = useMemo(
    () =>
      d.series[0].pontos.map((p, i) => {
        const linha: Record<string, string | number | null> = { data: p.data };
        d.series.forEach((s) => {
          const v = s.pontos[i]?.variacao_pct;
          linha[s.codigo] = v == null ? null : APLICADO * (1 + v / 100);
        });
        return linha;
      }),
    [d],
  );

  const alternar = (c: string) =>
    setLigadas((l) => (l.includes(c) ? l.filter((x) => x !== c) : [...l, c]));

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]">
      <div className="min-w-0">
        <ResponsiveContainer width="100%" height={340}>
          <LineChart
            data={dados}
            aria-label="Quanto R$ 1.000 teriam virado ao longo do tempo"
            margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
          >
            <CartesianGrid {...GRADE} />
            <XAxis dataKey="data" {...EIXO} tickFormatter={mesAno} minTickGap={36} />
            <YAxis {...EIXO} width={48} domain={["auto", "auto"]} tickFormatter={compacto} />
            <ReferenceLine y={APLICADO} stroke="rgb(var(--navy-500))" />
            <Tooltip
              {...TOOLTIP}
              itemSorter={(i) => -Number(i.value)}
              labelFormatter={(data) => diaMesAno(String(data))}
              formatter={(v, nome) => [brl(Number(v)), String(nome)]}
            />
            {series
              .filter((s) => s.visivel)
              .map((s) => (
                <Line
                  key={s.codigo}
                  name={s.nome}
                  dataKey={s.codigo}
                  stroke={s.cor}
                  strokeWidth={s.codigo === empresa ? 2.5 : 1.75}
                  strokeDasharray={s.traco}
                  dot={false}
                  connectNulls
                  isAnimationActive={false}
                />
              ))}
          </LineChart>
        </ResponsiveContainer>
      </div>

      <section className="min-w-0">
        <h3 className="text-sm font-medium text-zinc-100">Quanto R$ 1.000 teriam virado</h3>
        <p className="mt-1 text-xs text-zinc-400">Toque para mostrar ou esconder no gráfico.</p>
        <ul className="mt-2">
          {[...series]
            .sort((a, b) => (b.final ?? -Infinity) - (a.final ?? -Infinity))
            .map((s) => (
              <li key={s.codigo} className="border-t border-line first:border-t-0">
                <button
                  type="button"
                  disabled={s.codigo === empresa}
                  aria-pressed={s.visivel}
                  onClick={() => alternar(s.codigo)}
                  className={`flex min-h-[44px] w-full items-center gap-2.5 rounded-md px-1 py-1.5 text-left leading-snug text-[13px] transition-colors enabled:hover:bg-zinc-800/50 sm:min-h-[36px] ${
                    s.visivel ? "text-zinc-100" : "text-zinc-400"
                  }`}
                >
                  <span className={s.visivel ? "flex" : "flex opacity-30"}>
                    <Amostra cor={s.cor} traco={s.traco} />
                  </span>
                  <span
                    className={`mr-auto min-w-0 ${s.codigo === empresa ? "font-semibold" : ""}`}
                  >
                    {s.nome}
                  </span>
                  <span className="whitespace-nowrap font-semibold tabular-nums">
                    {brl(s.final)}
                  </span>
                  <span
                    className={`w-[68px] shrink-0 whitespace-nowrap text-right text-xs tabular-nums ${corVar(s.variacao_pct)}`}
                  >
                    {pctSinal(s.variacao_pct)}
                  </span>
                </button>
              </li>
            ))}
        </ul>
      </section>
    </div>
  );
}

export default function ComparacaoCard({ ticker, fii }: { ticker: string; fii: boolean }) {
  const [periodo, setPeriodo] = useState<PeriodoComparacao>("5a");
  const { dados, erro, carregando, tentarDeNovo } = useApi<ComparacaoResponse>(
    `/empresa/${encodeURIComponent(ticker)}/comparacao?periodo=${periodo}`,
  );
  const temSerie = !!dados?.series?.[0]?.pontos?.length;

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="eyebrow">R$ 1.000 investidos: comparação</h3>
        <Segmented
          rotulo="Período da comparação"
          valor={periodo}
          onChange={setPeriodo}
          opcoes={[
            ["1a", "1A"],
            ["2a", "2A"],
            ["5a", "5A"],
            ["10a", "10A"],
          ]}
        />
      </div>
      {erro === "falha" ? (
        <ErroBloco texto="Não conseguimos carregar a comparação agora." onTentar={tentarDeNovo} />
      ) : carregando && !dados ? (
        <>
          <p className="mb-3 text-[13px] text-zinc-400">
            Buscando CDI, inflação e índices. Na primeira vez pode levar cerca de meio minuto.
          </p>
          <Esqueleto texto="Carregando comparação..." altura="h-80" />
        </>
      ) : !dados || !temSerie ? (
        <Vazio>
          {dados?.avisos?.length
            ? dados.avisos.join(" ")
            : "Ainda não há histórico suficiente para comparar este ativo."}
        </Vazio>
      ) : (
        <div
          aria-busy={carregando}
          className={`space-y-4 transition-opacity ${carregando ? "opacity-50" : ""}`}
        >
          <Resumo d={dados} />
          <Conteudo d={dados} fii={fii} />
          <p className="text-xs leading-relaxed text-zinc-400">
            Simulação de uma aplicação única em {diaMesAno(dados.inicio)}, com dividendos
            reinvestidos e sem descontar impostos e taxas. Resultado passado não garante resultado
            futuro.
          </p>
          <Avisos avisos={dados.avisos} />
        </div>
      )}
    </Card>
  );
}
