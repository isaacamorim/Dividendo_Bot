"use client";

import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ProventosResponse } from "@/types/empresa";
import { useApi } from "@/hooks/useApi";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { COR, EIXO, GRADE, TOOLTIP } from "@/components/ui/grafico";
import { NumeroMagico, PrecoTeto, Radar } from "./DividendosExtras";
import { Avisos, ErroBloco, Esqueleto, Vazio } from "./Estados";
import { brl, corVar, diaMesAno, num, pct, pctSinal, VAZIO } from "./formato";

const MAX_ANOS = 10;
const PRIMEIROS = 6;

function Resumo({ d }: { d: ProventosResponse }) {
  const freq = d.frequencia ? d.frequencia[0].toUpperCase() + d.frequencia.slice(1) : VAZIO;
  const itens: { rotulo: string; valor: string; cor?: string }[] = [
    { rotulo: "Últimos 12 meses", valor: brl(d.total_12m) },
    { rotulo: "Yield em 12 meses", valor: pct(d.dy_12m) },
    d.media_anual_5a == null && d.media_disponivel
      ? {
          rotulo: `Média anual (${d.media_disponivel.anos} ${d.media_disponivel.anos === 1 ? "ano" : "anos"})`,
          valor: brl(d.media_disponivel.valor),
        }
      : { rotulo: "Média anual (5 anos)", valor: brl(d.media_anual_5a) },
    {
      rotulo: "Crescimento ao ano (5 anos)",
      valor: pctSinal(d.crescimento_5a_pct),
      cor: corVar(d.crescimento_5a_pct),
    },
    { rotulo: "Frequência", valor: freq },
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-5">
      {itens.map((i) => (
        <div key={i.rotulo} className="min-w-0">
          <dt className="text-[13px] text-zinc-400">{i.rotulo}</dt>
          <dd className={`mt-1 text-lg font-semibold tabular-nums ${i.cor ?? "text-zinc-50"}`}>
            {i.valor}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function PorAno({ d }: { d: ProventosResponse }) {
  const anos = [...(d.por_ano ?? [])].sort((a, b) => a.ano - b.ano).slice(-MAX_ANOS);
  if (!anos.length) return null;
  const parciais = anos.filter((a) => a.parcial).map((a) => a.ano);
  return (
    <section className="min-w-0">
      <h3 className="mb-3 text-sm font-medium text-zinc-100">Total pago por ano</h3>
      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={anos} margin={{ top: 20, right: 0, left: 0, bottom: 0 }}>
          <CartesianGrid {...GRADE} />
          <XAxis dataKey="ano" {...EIXO} interval="preserveStartEnd" />
          <YAxis {...EIXO} width={44} tickFormatter={(v: number) => num(v, 1)} />
          <Tooltip
            {...TOOLTIP}
            cursor={{ fill: "rgb(var(--navy-800))" }}
            labelFormatter={(ano) =>
              anos.find((a) => a.ano === ano)?.parcial ? `${ano} (parcial)` : String(ano)
            }
            formatter={(v) => [brl(Number(v)), "Total"]}
          />
          <Bar dataKey="total" maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {anos.map((a) => (
              <Cell
                key={a.ano}
                fill={COR.principal}
                fillOpacity={a.parcial ? 0.3 : 1}
                stroke={a.parcial ? COR.principal : undefined}
                strokeDasharray={a.parcial ? "3 3" : undefined}
              />
            ))}
            <LabelList
              dataKey="total"
              position="top"
              fontSize={10}
              fill="rgb(var(--navy-300))"
              formatter={(v) => num(Number(v))}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      {parciais.length > 0 && (
        <p className="mt-2 flex items-center gap-2 text-xs text-zinc-400">
          <span
            aria-hidden
            className="h-3 w-3 rounded-sm border border-dashed border-brand-500 bg-brand-500/30"
          />
          {parciais.join(" e ")}: valor parcial, o ano não está completo.
        </p>
      )}
    </section>
  );
}

function Pagamentos({ d }: { d: ProventosResponse }) {
  const [todos, setTodos] = useState(false);
  const lista = [...(d.pagamentos ?? [])].sort((a, b) => b.data_com.localeCompare(a.data_com));
  if (!lista.length) return null;
  return (
    <section className="min-w-0">
      <h3 className="text-sm font-medium text-zinc-100">Pagamentos</h3>
      <p className="mt-1 text-xs leading-relaxed text-zinc-400">
        Data-com é o último dia para ter o ativo e receber aquele pagamento.
      </p>
      <div id="lista-pagamentos" className={todos ? "mt-2 max-h-96 overflow-y-auto" : "mt-2"}>
        <table className="w-full text-[13px]">
          <thead className="sticky top-0 bg-surface-2">
            <tr>
              <th className="eyebrow py-2 text-left">Data-com</th>
              <th className="eyebrow py-2 pr-2 text-right">Valor por papel</th>
            </tr>
          </thead>
          <tbody>
            {(todos ? lista : lista.slice(0, PRIMEIROS)).map((p, i) => (
              <tr key={`${p.data_com}-${i}`} className="border-t border-line">
                <td className="py-2 text-zinc-300">{diaMesAno(p.data_com)}</td>
                <td className="py-2 pr-2 text-right font-medium text-zinc-50">
                  {brl(p.valor, 4)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {lista.length > PRIMEIROS && (
        <Button
          className="mt-3 w-full"
          aria-expanded={todos}
          aria-controls="lista-pagamentos"
          onClick={() => setTodos(!todos)}
        >
          {todos ? "Ver menos" : `Ver todos os ${lista.length} pagamentos`}
        </Button>
      )}
    </section>
  );
}

export default function ProventosCard({
  ticker,
  qtd,
}: {
  ticker: string;
  /** Quantas o usuário tem, se tiver. */
  qtd: number | null | undefined;
}) {
  const { dados, erro, carregando, tentarDeNovo } = useApi<ProventosResponse>(
    `/proventos/${encodeURIComponent(ticker)}`,
  );
  const vazio = dados && !dados.pagamentos?.length && !dados.por_ano?.some((a) => a.total > 0);
  return (
    <Card titulo="Dividendos">
      {carregando ? (
        <Esqueleto texto="Carregando dividendos..." />
      ) : erro === "falha" ? (
        <ErroBloco
          texto="Não conseguimos carregar os dividendos agora."
          onTentar={tentarDeNovo}
        />
      ) : !dados || vazio ? (
        // O aviso da API diz o motivo (fonte fora do ar ou nenhum pagamento de fato).
        <Vazio>
          {dados?.avisos?.length
            ? dados.avisos.join(" ")
            : "Não encontramos pagamentos de dividendos deste ativo."}
        </Vazio>
      ) : (
        <div className="space-y-6">
          <Resumo d={dados} />
          <div className="grid gap-8 border-t border-line pt-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <PorAno d={dados} />
            <Pagamentos d={dados} />
          </div>
          <Radar radar={dados.radar} />
          <NumeroMagico magico={dados.numero_magico} qtd={qtd} />
          <PrecoTeto teto={dados.preco_teto_bazin} />
          <Avisos avisos={dados.avisos} />
        </div>
      )}
    </Card>
  );
}
