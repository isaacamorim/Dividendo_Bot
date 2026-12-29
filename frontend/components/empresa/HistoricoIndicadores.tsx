"use client";

import { useState } from "react";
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

const celCls = "whitespace-nowrap px-3 py-2 text-right";
const fixaCls = "sticky left-0 bg-surface-2 px-3 py-2 text-left";

export default function HistoricoIndicadores({ d }: { d: BalancosResponse }) {
  const [escolhido, setEscolhido] = useState<ChaveIndicador>("pl");
  const [tabela, setTabela] = useState(false);

  // Do mais antigo ao mais novo; "Atual" são os últimos 12 meses no preço de hoje.
  const colunas = [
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
  const comDado = colunas.findIndex((c) => c.ind[chave] != null);
  const dados = colunas
    .slice(comDado)
    .map((c) => ({ rotulo: c.rotulo, valor: c.ind[chave] ?? null }));

  return (
    <Card titulo="Histórico de indicadores">
      <div className="max-w-xs">
        <label htmlFor="indicador-historico" className={rotuloCls}>
          Indicador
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
          <LineChart data={dados} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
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
        Calculado com os balanços entregues à CVM. Pode diferir dos indicadores do início da página,
        que vêm de outra fonte. Falta de ponto quer dizer que não há dado naquele ano.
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
        <div
          id="tabela-indicadores"
          role="region"
          aria-label="Tabela de indicadores por ano"
          tabIndex={0}
          className="mt-4 overflow-x-auto rounded-md border border-line"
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
              {todos.map(([k, texto, fmt]) => (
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
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
