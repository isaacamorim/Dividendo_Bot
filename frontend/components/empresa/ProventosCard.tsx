"use client";

import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ReferenceLine,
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
import { Avisos, ErroBloco, Esqueleto, Recolhido, Vazio } from "./Estados";
import { brl, corVar, diaMesAno, mesAno, num, pct, pctSinal, VAZIO } from "./formato";

const MAX_ANOS = 10;
const PRIMEIROS = 12;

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
    ...(d.crescimento_5a_pct == null
      ? []
      : [
          {
            rotulo: "Crescimento ao ano (5 anos)",
            valor: pctSinal(d.crescimento_5a_pct),
            cor: corVar(d.crescimento_5a_pct),
          },
        ]),
    { rotulo: "Frequência", valor: freq },
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-4 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none">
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
  const media = d.media_anual_5a;
  const parciais = anos.filter((a) => a.parcial).map((a) => a.ano);
  return (
    <section className="min-w-0">
      <h4 className="mb-3 text-sm font-medium text-zinc-100">Total pago por ano</h4>
      <ResponsiveContainer width="100%" height={240}>
        <BarChart
          data={anos}
          aria-label="Total pago por papel em cada ano"
          margin={{ top: 20, right: 0, left: 0, bottom: 0 }}>
          <CartesianGrid {...GRADE} />
          <XAxis dataKey="ano" {...EIXO} interval="preserveStartEnd" />
          <YAxis {...EIXO} width={44} tickFormatter={(v: number) => num(v, Math.max(...anos.map((a) => a.total)) < 4 ? 2 : 1)} />
          <Tooltip
            {...TOOLTIP}
            cursor={{ fill: "rgb(var(--navy-800))" }}
            labelFormatter={(ano) =>
              anos.find((a) => a.ano === ano)?.parcial ? `${ano} (parcial)` : String(ano)
            }
            formatter={(v) => [brl(Number(v)), "Total"]}
          />
          {media != null && (
            <ReferenceLine y={media} stroke={COR.referencia} strokeDasharray="5 4" />
          )}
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
      {media != null && (
        <p className="mt-2 flex items-center gap-2 text-xs text-zinc-400">
          <span aria-hidden className="w-3 border-t-2 border-dashed border-zinc-300" />
          Média dos últimos 5 anos completos: {brl(media)}.
        </p>
      )}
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
  const [aberta, setAberta] = useState(false);
  const lista = [...(d.pagamentos ?? [])].sort((a, b) => b.data_com.localeCompare(a.data_com));
  if (!lista.length) return null;
  // Pode haver dois no mesmo mês, ou no mesmo dia: o índice é que separa as barras.
  const ultimos = lista
    .slice(0, PRIMEIROS)
    .reverse()
    .map((p, i) => ({ ...p, i }));
  return (
    <section className="min-w-0">
      <h4 className="mb-3 text-sm font-medium text-zinc-100">
        {ultimos.length > 1 ? `Últimos ${ultimos.length} pagamentos` : "Último pagamento"}
      </h4>
      <ResponsiveContainer width="100%" height={240}>
        <BarChart
          data={ultimos}
          aria-label="Valor por papel nos últimos pagamentos"
          margin={{ top: 20, right: 0, left: 0, bottom: 0 }}
        >
          <CartesianGrid {...GRADE} />
          <XAxis
            dataKey="i"
            {...EIXO}
            minTickGap={8}
            tickFormatter={(i: number) => mesAno(ultimos[i].data_com)}
          />
          <YAxis {...EIXO} width={44} tickFormatter={(v: number) => num(v)} />
          <Tooltip
            {...TOOLTIP}
            cursor={{ fill: "rgb(var(--navy-800))" }}
            labelFormatter={(i) => `Data-com ${diaMesAno(ultimos[Number(i)]?.data_com)}`}
            formatter={(v) => [`R$ ${num(Number(v), 4)}`, "Por papel"]}
          />
          <Bar
            dataKey="valor"
            fill={COR.principal}
            maxBarSize={24}
            radius={[4, 4, 0, 0]}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
      <p className="mt-2 text-xs leading-relaxed text-zinc-400">
        Pela data-com: o último dia para ter o ativo e receber aquele pagamento.
      </p>
      <Button
        className="mt-3 w-full sm:w-auto"
        aria-expanded={aberta}
        aria-controls="lista-pagamentos"
        onClick={() => setAberta(!aberta)}
      >
        {aberta ? "Esconder lista" : `Ver lista de pagamentos (${lista.length})`}
      </Button>
      {aberta && (
        <div
          id="lista-pagamentos"
          role="region"
          aria-label="Lista de pagamentos"
          tabIndex={0}
          className="mt-3 max-h-80 overflow-y-auto"
        >
          <table className="w-full text-[13px]">
            <thead className="sticky top-0 bg-surface-2">
              <tr>
                <th className="eyebrow py-2 text-left">Data-com</th>
                <th className="eyebrow py-2 pr-2 text-right">Valor por papel</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((p, i) => (
                <tr key={`${p.data_com}-${i}`} className="border-t border-line">
                  <td className="py-2 text-zinc-300">{diaMesAno(p.data_com)}</td>
                  <td className="py-2 pr-2 text-right font-medium text-zinc-50">
                    R$ {num(p.valor, 4)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Histórico num cartão, calendário e contas em outro. Quem busca é a página, porque o
 *  cabeçalho usa os mesmos dados. */
export default function ProventosCard({
  proventos: { dados, erro, carregando, tentarDeNovo },
  qtd,
}: {
  proventos: ReturnType<typeof useApi<ProventosResponse>>;
  /** Quantas o usuário tem, se tiver. */
  qtd: number | null | undefined;
}) {
  if (carregando) return <Esqueleto texto="Carregando dividendos..." altura="h-96" />;
  const vazio = dados && !dados.pagamentos?.length && !dados.por_ano?.some((a) => a.total > 0);
  if (erro === "falha" || !dados || vazio) {
    return (
      <Card titulo="Histórico de pagamentos">
        {erro === "falha" ? (
          <ErroBloco
            texto="Não conseguimos carregar os dividendos agora."
            onTentar={tentarDeNovo}
          />
        ) : (
          // O aviso da API diz o motivo (fonte fora do ar ou nenhum pagamento de fato).
          <Vazio>
            {dados?.avisos?.length
              ? dados.avisos.join(" ")
              : "Não encontramos pagamentos de dividendos deste ativo."}
          </Vazio>
        )}
      </Card>
    );
  }
  return (
    <>
      <Card titulo="Histórico de pagamentos">
        <Resumo d={dados} />
        <div className="mt-5 grid gap-8 border-t border-line pt-5 lg:grid-cols-2">
          <PorAno d={dados} />
          <Pagamentos d={dados} />
        </div>
        {!!dados.avisos?.length && (
          <div className="mt-4">
            <Recolhido titulo="Sobre estes dados">
              <Avisos avisos={dados.avisos} />
            </Recolhido>
          </div>
        )}
      </Card>
      {(dados.radar || dados.numero_magico || dados.preco_teto_bazin) && (
        <Card titulo="Calendário e contas" className="[&>section+section]:mt-6">
          <Radar radar={dados.radar} />
          <NumeroMagico magico={dados.numero_magico} qtd={qtd} />
          <PrecoTeto teto={dados.preco_teto_bazin} />
        </Card>
      )}
    </>
  );
}
