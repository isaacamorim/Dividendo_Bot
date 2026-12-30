"use client";

import { ReactNode, useMemo, useState } from "react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Periodo, PrecosResponse } from "@/types/empresa";
import { useApi } from "@/hooks/useApi";
import Card from "@/components/ui/Card";
import Segmented from "@/components/ui/Segmented";
import { CATEGORIAS, COR, EIXO, GRADE, TOOLTIP } from "@/components/ui/grafico";
import { Avisos, ErroBloco, Esqueleto, Vazio } from "./Estados";
import { brl, compacto, corVar, diaMes, diaMesAno, mesAno, num, pctSinal } from "./formato";

export const PERIODOS = [
  ["1m", "1M"],
  ["6m", "6M"],
  ["1a", "1A"],
  ["5a", "5A"],
  ["max", "Máx."],
] as const;

const NO_PERIODO: Record<Periodo, string> = {
  "1m": "em 1 mês",
  "6m": "em 6 meses",
  "1a": "em 1 ano",
  "5a": "em 5 anos",
  max: "em todo o histórico",
};

const POR_INTERVALO = { dia: " por dia", semana: " por semana", mes: " por mês" };

type Modo = "preco" | "ibov";
type Serie = "ma50" | "ma200" | "volume";

const NOMES: Record<string, string> = {
  fechamento: "Preço",
  ma50: "Média de 50 dias",
  ma200: "Média de 200 dias",
};
// Média longa tracejada: as linhas se distinguem mesmo sem enxergar a cor.
const COR_MA50 = CATEGORIAS[1];
const TRACO = "5 4";
const MARGEM = { top: 8, right: 8, left: 0, bottom: 0 };
const LARGURA_Y = 48;

/** Marcas redondas sem descer de -100%: não existe perda maior que essa. */
function escalaPct(valores: number[]) {
  const min = Math.min(...valores);
  const max = Math.max(...valores);
  const passo =
    [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find((p) => (max - min) / p <= 5) ??
    10000;
  const de = Math.floor(min / passo) * passo;
  const ate = Math.ceil(max / passo) * passo;
  const ticks = [];
  for (let t = de; t <= ate; t += passo) if (t >= -100) ticks.push(t);
  return { domain: [Math.max(-100, de), ate], ticks };
}

const Amostra = ({ cor, tracejada = false }: { cor: string; tracejada?: boolean }) => (
  <span
    aria-hidden
    className="w-4 border-t-2"
    style={{ borderColor: cor, borderStyle: tracejada ? "dashed" : "solid" }}
  />
);

function Alternar({
  ligado,
  disponivel,
  onClick,
  children,
}: {
  ligado: boolean;
  disponivel: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={ligado && disponivel}
      disabled={!disponivel}
      title={disponivel ? undefined : "Sem dados neste período"}
      className={`inline-flex min-h-[44px] items-center gap-2 rounded-md border px-3 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 sm:h-8 sm:min-h-0 ${
        ligado && disponivel
          ? "border-zinc-600 bg-zinc-800 text-zinc-50"
          : "border-line text-zinc-400 hover:text-zinc-100"
      }`}
    >
      {children}
    </button>
  );
}

function Precos({ d }: { d: PrecosResponse }) {
  const [ligadas, setLigadas] = useState<Record<Serie, boolean>>({
    ma50: false,
    ma200: false,
    volume: false,
  });
  const tem = (s: Serie) => d.pontos.some((p) => p[s] != null);
  const mostra = (s: Serie) => ligadas[s] && tem(s);
  const alternar = (s: Serie) => setLigadas((l) => ({ ...l, [s]: !l[s] }));
  const longo = d.periodo === "5a" || d.periodo === "max";
  const eixoX = { dataKey: "data", ...EIXO, tickFormatter: longo ? mesAno : diaMes, minTickGap: 36 };
  const casas = Math.max(...d.pontos.map((p) => p.fechamento ?? 0)) < 10 ? 2 : 0;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Alternar ligado={ligadas.ma50} disponivel={tem("ma50")} onClick={() => alternar("ma50")}>
          <Amostra cor={COR_MA50} />
          <span>
            Média 50<span className="max-sm:sr-only"> dias</span>
          </span>
        </Alternar>
        <Alternar
          ligado={ligadas.ma200}
          disponivel={tem("ma200")}
          onClick={() => alternar("ma200")}
        >
          <Amostra cor={COR.referencia} tracejada />
          <span>
            Média 200<span className="max-sm:sr-only"> dias</span>
          </span>
        </Alternar>
        <Alternar
          ligado={ligadas.volume}
          disponivel={tem("volume")}
          onClick={() => alternar("volume")}
        >
          Volume
        </Alternar>
      </div>

      <ResponsiveContainer width="100%" height={300}>
        <ComposedChart data={d.pontos} syncId="preco" margin={MARGEM} aria-label="Preço no período">
          <CartesianGrid {...GRADE} />
          <XAxis {...eixoX} />
          <YAxis
            {...EIXO}
            width={LARGURA_Y}
            domain={["auto", "auto"]}
            tickFormatter={(v: number) => num(v, casas)}
          />
          <Tooltip
            {...TOOLTIP}
            labelFormatter={(data) => {
              const v = d.pontos.find((p) => p.data === data)?.volume;
              const dia = diaMesAno(String(data));
              return v == null ? dia : `${dia} · volume ${compacto(v)}`;
            }}
            formatter={(v, nome) => [brl(Number(v)), NOMES[String(nome)] ?? String(nome)]}
          />
          <Area
            type="linear"
            dataKey="fechamento"
            stroke={COR.principal}
            strokeWidth={2}
            fill={COR.principal}
            fillOpacity={0.05}
            connectNulls
            isAnimationActive={false}
          />
          {mostra("ma50") && (
            <Line
              dataKey="ma50"
              stroke={COR_MA50}
              strokeWidth={1.5}
              dot={false}
              isAnimationActive={false}
            />
          )}
          {mostra("ma200") && (
            <Line
              dataKey="ma200"
              stroke={COR.referencia}
              strokeWidth={1.5}
              strokeDasharray={TRACO}
              dot={false}
              isAnimationActive={false}
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>

      {mostra("volume") && (
        <div>
          <div className="text-xs text-zinc-400">
            Volume negociado{POR_INTERVALO[d.intervalo ?? "dia"]}
          </div>
          <ResponsiveContainer width="100%" height={72}>
            <BarChart data={d.pontos} syncId="preco" margin={MARGEM}>
              <XAxis {...eixoX} hide />
              <YAxis {...EIXO} width={LARGURA_Y} tickCount={2} tickFormatter={compacto} />
              <Tooltip content={() => null} cursor={{ fill: "rgb(var(--navy-700))" }} />
              <Bar
                dataKey="volume"
                fill="rgb(var(--navy-500))"
                maxBarSize={16}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

function Comparacao({ d, ticker }: { d: PrecosResponse; ticker: string }) {
  // Os dois começam em 0% no início do período, para caberem na mesma escala.
  const dados = useMemo(() => {
    const ibov = new Map((d.ibov ?? []).map((p) => [p.data, p.variacao_pct]));
    const base = d.pontos.find((p) => p.fechamento)?.fechamento;
    return d.pontos.map((p) => ({
      data: p.data,
      ativo: base && p.fechamento != null ? (p.fechamento / base - 1) * 100 : null,
      ibov: ibov.get(p.data) ?? null,
    }));
  }, [d]);

  const ultimo = (k: "ativo" | "ibov") =>
    dados.reduce<number | null>((v, p) => p[k] ?? v, null);
  if (ultimo("ibov") == null) {
    return <Vazio>A comparação com o Ibovespa não está disponível neste período.</Vazio>;
  }

  const longo = d.periodo === "5a" || d.periodo === "max";
  const linhas = [
    { chave: "ativo" as const, nome: ticker, cor: COR.principal, tracejada: false },
    { chave: "ibov" as const, nome: "Ibovespa", cor: COR.referencia, tracejada: true },
  ];
  return (
    <div className="space-y-3">
      <ul className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-zinc-300 sm:min-h-[32px]">
        {linhas.map((l) => (
          <li key={l.chave} className="flex items-center gap-2">
            <Amostra cor={l.cor} tracejada={l.tracejada} /> {l.nome}
            <span className="font-semibold tabular-nums text-zinc-50">
              {pctSinal(ultimo(l.chave))}
            </span>
          </li>
        ))}
      </ul>
      <ResponsiveContainer width="100%" height={300}>
        <LineChart
          data={dados}
          margin={MARGEM}
          aria-label={`Variação de ${ticker} e do Ibovespa no período`}
        >
          <CartesianGrid {...GRADE} />
          <XAxis
            dataKey="data"
            {...EIXO}
            tickFormatter={longo ? mesAno : diaMes}
            minTickGap={36}
          />
          <YAxis
            {...EIXO}
            width={LARGURA_Y}
            {...escalaPct(dados.flatMap((p) => [p.ativo ?? 0, p.ibov ?? 0]))}
            tickFormatter={(v: number) => `${num(v, 0)}%`}
          />
          <ReferenceLine y={0} stroke="rgb(var(--navy-500))" />
          <Tooltip
            {...TOOLTIP}
            labelFormatter={(data) => diaMesAno(String(data))}
            formatter={(v, nome) => [pctSinal(Number(v)), String(nome)]}
          />
          {linhas.map((l) => (
            <Line
              key={l.chave}
              name={l.nome}
              dataKey={l.chave}
              stroke={l.cor}
              strokeWidth={2}
              strokeDasharray={l.tracejada ? TRACO : undefined}
              dot={false}
              connectNulls
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
      <p className="text-xs text-zinc-400">
        Os dois começam em 0% no início do período.
      </p>
    </div>
  );
}

export default function GraficoPreco({ ticker }: { ticker: string }) {
  const [periodo, setPeriodo] = useState<Periodo>("1a");
  const [modo, setModo] = useState<Modo>("preco");
  const { dados, erro, carregando, tentarDeNovo } = useApi<PrecosResponse>(
    `/empresa/${encodeURIComponent(ticker)}/precos?periodo=${periodo}`,
  );

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h3 className="eyebrow">Histórico de preço</h3>
          {dados && !carregando && dados.variacao_pct != null && (
            <span className="text-[13px] tabular-nums text-zinc-400">
              <strong className={`font-semibold ${corVar(dados.variacao_pct)}`}>
                {pctSinal(dados.variacao_pct)}
              </strong>{" "}
              {NO_PERIODO[periodo]}
            </span>
          )}
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          <Segmented
            rotulo="Tipo de gráfico"
            valor={modo}
            onChange={setModo}
            opcoes={[
              ["preco", "Preço"],
              ["ibov", "Contra o Ibovespa"],
            ]}
          />
          <Segmented rotulo="Período" valor={periodo} onChange={setPeriodo} opcoes={PERIODOS} />
        </div>
      </div>

      {erro === "falha" ? (
        <ErroBloco
          texto="Não conseguimos carregar o gráfico de preços agora."
          onTentar={tentarDeNovo}
        />
      ) : carregando && !dados ? (
        <Esqueleto texto="Carregando gráfico de preços..." altura="h-[420px]" />
      ) : !dados?.pontos?.some((p) => p.fechamento != null) ? (
        <Vazio>
          {dados?.avisos?.length
            ? dados.avisos.join(" ")
            : "Ainda não há histórico de preços para este ativo."}
        </Vazio>
      ) : (
        <div
          aria-busy={carregando}
          className={`transition-opacity ${carregando ? "opacity-50" : ""}`}
        >
          {modo === "preco" ? <Precos d={dados} /> : <Comparacao d={dados} ticker={ticker} />}
          <p className="mt-3 text-xs leading-relaxed text-zinc-400">
            Preços passados ajustados por dividendos e desdobramentos: podem ser menores que os
            negociados na época, e a variação já conta os dividendos pagos.
          </p>
          {dados.avisos && dados.avisos.length > 0 && (
            <div className="mt-4">
              <Avisos avisos={dados.avisos} />
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
