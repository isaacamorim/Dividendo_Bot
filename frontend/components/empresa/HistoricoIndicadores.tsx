"use client";

import { Fragment, useState } from "react";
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
import { BalancosResponse, ChaveIndicador } from "@/types/empresa";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { Select, rotuloCls } from "@/components/ui/Input";
import { COR, EIXO, GRADE, TOOLTIP } from "@/components/ui/grafico";
import { brl, num, pct } from "./formato";

type V = number | null | undefined;
const vezes = (v: V) => num(v);
const porcento = (v: V) => pct(v);
const reais = (v: V) => brl(v);

type Def = [ChaveIndicador, string, (v: V) => string];
const GRUPOS: { nome: string; itens: Def[] }[] = [
  {
    nome: "Preço",
    itens: [
      ["pl", "P/L", vezes],
      ["pvp", "P/VP", vezes],
      ["dy", "Dividend yield", porcento],
      ["payout", "Payout", porcento],
      ["psr", "PSR", vezes],
      ["ev_ebitda", "EV/EBITDA", vezes],
      ["ev_ebit", "EV/EBIT", vezes],
      ["p_ebitda", "P/EBITDA", vezes],
      ["p_ebit", "P/EBIT", vezes],
      ["p_ativo", "P/Ativo", vezes],
      ["lpa", "Lucro por ação", reais],
      ["vpa", "Valor patrimonial por ação", reais],
    ],
  },
  {
    nome: "Rentabilidade e margens",
    itens: [
      ["roe", "ROE", porcento],
      ["roic", "ROIC", porcento],
      ["roa", "ROA", porcento],
      ["giro_ativos", "Giro dos ativos", vezes],
      ["margem_bruta", "Margem bruta", porcento],
      ["margem_ebitda", "Margem EBITDA", porcento],
      ["margem_ebit", "Margem EBIT", porcento],
      ["margem_liquida", "Margem líquida", porcento],
    ],
  },
  {
    nome: "Endividamento",
    itens: [
      ["divida_liquida_ebitda", "Dívida líquida / EBITDA", vezes],
      ["divida_liquida_ebit", "Dívida líquida / EBIT", vezes],
      ["divida_liquida_patrimonio", "Dívida líquida / patrimônio", vezes],
      ["divida_bruta_patrimonio", "Dívida bruta / patrimônio", vezes],
      ["patrimonio_ativos", "Patrimônio / ativos", vezes],
      ["passivos_ativos", "Passivos / ativos", vezes],
      ["liquidez_corrente", "Liquidez corrente", vezes],
    ],
  },
];

// Em miniatura, os seis primeiros que tiverem dado: banco, por exemplo, não tem dívida/EBITDA.
const MINIATURAS: ChaveIndicador[] = [
  "pl",
  "pvp",
  "dy",
  "roe",
  "margem_liquida",
  "divida_liquida_ebitda",
  "payout",
  "roa",
  "lpa",
];

type Coluna = { rotulo: string; ind: BalancosResponse["anos"][number]["indicadores"] };

/** Corta os anos do começo em que o indicador ainda não existe. */
const serie = (colunas: Coluna[], k: ChaveIndicador) =>
  colunas
    .slice(Math.max(0, colunas.findIndex((c) => c.ind[k] != null)))
    .map((c) => ({ rotulo: c.rotulo, valor: c.ind[k] ?? null }));

function Miniatura({
  nome,
  dados,
  formato,
  ativa,
  onClick,
}: {
  nome: string;
  dados: ReturnType<typeof serie>;
  formato: (v: V) => string;
  ativa: boolean;
  onClick: () => void;
}) {
  const fim = dados[dados.length - 1];
  return (
    <button
      type="button"
      aria-pressed={ativa}
      onClick={onClick}
      className={`min-w-0 rounded-md border p-3 text-left transition-colors ${
        ativa
          ? "border-brand-500 bg-brand-500/10"
          : "border-line bg-surface hover:border-zinc-600"
      }`}
    >
      <span className="block text-xs text-zinc-300">{nome}</span>
      <span className="mt-1 block text-lg font-semibold tabular-nums tracking-tight text-zinc-50">
        {formato(fim.valor)}
      </span>
      <span aria-hidden className="pointer-events-none mt-2 block">
        <ResponsiveContainer width="100%" height={40}>
          <LineChart
            data={dados}
            accessibilityLayer={false}
            margin={{ top: 4, right: 4, left: 4, bottom: 4 }}
          >
            <YAxis hide domain={["dataMin", "dataMax"]} />
            <Line
              dataKey="valor"
              stroke={ativa ? COR.principal : COR.referencia}
              strokeWidth={1.75}
              dot={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
        <span className="mt-1 flex justify-between text-[11px] tabular-nums text-zinc-400">
          <span>{dados[0].rotulo}</span>
          <span>{fim.rotulo}</span>
        </span>
      </span>
    </button>
  );
}

const celCls = "whitespace-nowrap px-3 py-2 text-right";
const fixaCls = "sticky left-0 bg-surface-2 px-3 py-2 text-left";

export default function HistoricoIndicadores({ d }: { d: BalancosResponse }) {
  const [escolhido, setEscolhido] = useState<ChaveIndicador>("roe");
  const [tabela, setTabela] = useState(false);

  // Do mais antigo ao mais novo; "Atual" são os últimos 12 meses no preço de hoje.
  const colunas: Coluna[] = [
    ...d.anos.map((a) => ({ rotulo: String(a.ano), ind: a.indicadores })),
    ...(d.atual ? [{ rotulo: "Atual", ind: d.atual.indicadores }] : []),
  ];
  const grupos = GRUPOS.map((g) => ({
    ...g,
    itens: g.itens.filter(([k]) => colunas.some((c) => c.ind[k] != null)),
  })).filter((g) => g.itens.length > 0);
  const todos = grupos.flatMap((g) => g.itens);
  if (!todos.length) return null;

  const [chave, nome, formato] = todos.find(([k]) => k === escolhido) ?? todos[0];
  const dados = serie(colunas, chave);
  const minis = MINIATURAS.flatMap((k) => todos.filter((t) => t[0] === k))
    .filter(([k]) => colunas.filter((c) => c.ind[k] != null).length > 1)
    .slice(0, 6);

  return (
    <Card titulo="Histórico de indicadores">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {minis.map(([k, texto, fmt]) => (
          <Miniatura
            key={k}
            nome={texto}
            dados={serie(colunas, k)}
            formato={fmt}
            ativa={k === chave}
            onClick={() => setEscolhido(k)}
          />
        ))}
      </div>
      <div className="mt-5 max-w-xs">
        <label htmlFor="indicador-historico" className={rotuloCls}>
          Ver em detalhe
        </label>
        <Select
          id="indicador-historico"
          className="w-full"
          value={chave}
          onChange={(e) => setEscolhido(e.target.value as ChaveIndicador)}
        >
          {grupos.map((g) => (
            <optgroup key={g.nome} label={g.nome}>
              {g.itens.map(([k, texto]) => (
                <option key={k} value={k}>
                  {texto}
                </option>
              ))}
            </optgroup>
          ))}
        </Select>
      </div>

      <div className="mt-5">
        <ResponsiveContainer width="100%" height={240}>
          <LineChart
            data={dados}
            aria-label={`${nome} por ano`}
            margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
            <CartesianGrid {...GRADE} />
            <XAxis dataKey="rotulo" {...EIXO} minTickGap={10} />
            <YAxis
              {...EIXO}
              width={52}
              tickFormatter={(v: number) =>
                v.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) +
                (formato === porcento ? "%" : "")
              }
            />
            <ReferenceLine y={0} stroke="rgb(var(--navy-500))" />
            <Tooltip {...TOOLTIP} formatter={(v) => [formato(Number(v)), nome]} />
            <Line
              dataKey="valor"
              stroke={COR.principal}
              strokeWidth={2}
              dot={{ r: 3.5, fill: COR.principal, strokeWidth: 0 }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-zinc-400">
        Calculado com os balanços entregues à CVM. Falta de ponto quer dizer que não há dado naquele ano.
      </p>

      <Button
        className="mt-4 w-full sm:w-auto"
        aria-expanded={tabela}
        aria-controls="tabela-indicadores"
        onClick={() => setTabela(!tabela)}
      >
        {tabela ? "Esconder tabela" : "Ver tabela completa"}
      </Button>
      {tabela && (
        <p className="mt-4 text-xs text-zinc-400">
          Role a tabela para o lado para ver os anos mais antigos.
        </p>
      )}
      {tabela && (
        <div
          id="tabela-indicadores"
          role="region"
          aria-label="Tabela de indicadores por ano"
          tabIndex={0}
          className="mt-2 overflow-x-auto rounded-md border border-line"
        >
          <table className="w-full text-[13px]">
            <thead>
              <tr>
                <th scope="col" className={`eyebrow ${fixaCls}`}>
                  Indicador
                </th>
                {[...colunas].reverse().map((c) => (
                  <th key={c.rotulo} scope="col" className={`eyebrow ${celCls}`}>
                    {c.rotulo}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {grupos.map((g) => (
                <Fragment key={g.nome}>
                  <tr className="border-t border-line bg-surface">
                    <th
                      scope="colgroup"
                      colSpan={colunas.length + 1}
                      className="px-3 py-2 text-left text-xs font-semibold text-zinc-300"
                    >
                      <span className="sticky left-3">{g.nome}</span>
                    </th>
                  </tr>
                  {g.itens.map(([k, texto, fmt]) => (
                    <tr key={k} className="border-t border-line">
                      <th
                        scope="row"
                        className={`max-w-[130px] font-medium text-zinc-200 sm:max-w-none ${fixaCls}`}
                      >
                        {texto}
                      </th>
                      {[...colunas].reverse().map((c) => (
                        <td key={c.rotulo} className={`text-zinc-300 ${celCls}`}>
                          {fmt(c.ind[k])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
