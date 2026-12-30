"use client";

import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BalancosResponse } from "@/types/empresa";
import Card from "@/components/ui/Card";
import Segmented from "@/components/ui/Segmented";
import { CATEGORIAS, COR, EIXO, GRADE, TOOLTIP } from "@/components/ui/grafico";
import Escolha from "./Escolha";
import { brl, brlCompacto, compacto, num, pct, pctSinal } from "./formato";

type Linha = { rotulo: string } & Record<string, string | number | null>;
type Serie = { chave: string; nome: string; cor: string };
type Painel = {
  titulo: string;
  series: Serie[];
  linha?: boolean;
  referencia?: { y: number; texto: string };
  /** Só na visão por trimestre: por ano, já está no histórico de indicadores. */
  soTrimestre?: boolean;
  eixo: (v: number) => string;
  valor: (v: number) => string;
};
type Visao = { nome: string; nota: string; paineis: Painel[]; trimestral?: boolean };
type ChaveVisao = "resultado" | "cotacao" | "caixa" | "patrimonio" | "payout";

const [AZUL, LARANJA, VERDE_AGUA] = [COR.principal, CATEGORIAS[1], CATEGORIAS[2]];
const reais = { eixo: compacto, valor: (v: number) => brlCompacto(v) };
const percentual = { eixo: (v: number) => `${num(v, 0)}%`, valor: (v: number) => pct(v) };

// Medidas de escala diferente ficam em gráficos separados, um sobre o outro: dois eixos
// no mesmo gráfico sugerem uma relação que depende só da escala escolhida.
const VISOES: Record<ChaveVisao, Visao> = {
  resultado: {
    nome: "Receita e lucro",
    nota: "Receita é tudo o que entrou; lucro é o que sobrou depois de todas as contas.",
    trimestral: true,
    paineis: [
      {
        titulo: "Receita e lucro",
        series: [
          { chave: "receita", nome: "Receita", cor: AZUL },
          { chave: "lucro", nome: "Lucro", cor: LARANJA },
        ],
        ...reais,
      },
      {
        titulo: "Margem líquida",
        series: [{ chave: "margem", nome: "Margem líquida", cor: LARANJA }],
        linha: true,
        soTrimestre: true,
        ...percentual,
      },
    ],
  },
  cotacao: {
    nome: "Lucro e cotação",
    nota: "Compare a direção dos dois ao longo dos anos. A cotação é a do fim de cada ano.",
    paineis: [
      { titulo: "Lucro", series: [{ chave: "lucro", nome: "Lucro", cor: LARANJA }], ...reais },
      {
        titulo: "Cotação",
        series: [{ chave: "cotacao", nome: "Cotação", cor: AZUL }],
        linha: true,
        eixo: (v) => num(v, 0),
        valor: (v) => brl(v),
      },
    ],
  },
  caixa: {
    nome: "Fluxo de caixa",
    nota: "Operação é o dinheiro que o negócio gerou. Investimento costuma ser negativo, porque é dinheiro gasto para crescer. Financiamento reúne empréstimos, pagamento de dívidas e dividendos.",
    paineis: [
      {
        titulo: "Entrada e saída de dinheiro",
        series: [
          { chave: "fco", nome: "Operação", cor: AZUL },
          { chave: "fci", nome: "Investimento", cor: LARANJA },
          { chave: "fcf", nome: "Financiamento", cor: VERDE_AGUA },
        ],
        ...reais,
      },
    ],
  },
  patrimonio: {
    nome: "Patrimônio",
    nota: "Patrimônio é o que sobra para os sócios quando se tira tudo o que a empresa deve.",
    paineis: [
      {
        titulo: "Patrimônio dos sócios",
        series: [{ chave: "patrimonio", nome: "Patrimônio", cor: AZUL }],
        ...reais,
      },
    ],
  },
  payout: {
    nome: "Payout e dividendos",
    nota: "Payout é a parte do lucro distribuída. Acima de 100%, a empresa pagou mais do que lucrou no ano. No payout, ano sem barra teve prejuízo ou está sem dado.",
    paineis: [
      {
        titulo: "Payout",
        series: [{ chave: "payout", nome: "Payout", cor: LARANJA }],
        referencia: { y: 100, texto: "Todo o lucro" },
        ...percentual,
      },
      {
        titulo: "Dividend yield",
        series: [{ chave: "dy", nome: "Dividend yield", cor: AZUL }],
        ...percentual,
      },
    ],
  },
};

const temDado = (p: Painel, dados: Linha[]) =>
  p.series.some((s) => dados.some((d) => d[s.chave] != null));

function Grafico({ painel, dados, altura }: { painel: Painel; dados: Linha[]; altura: number }) {
  const comum = { data: dados, "aria-label": painel.titulo, margin: { top: 8, right: 8, left: 0, bottom: 0 } };
  const base = (
    <>
      <CartesianGrid {...GRADE} />
      <XAxis dataKey="rotulo" {...EIXO} minTickGap={10} />
      <YAxis {...EIXO} width={52} tickFormatter={painel.eixo} />
      <ReferenceLine y={0} stroke="rgb(var(--navy-500))" />
      {painel.referencia && (
        <ReferenceLine
          y={painel.referencia.y}
          stroke={COR.referencia}
          strokeDasharray="5 4"
          label={{
            value: painel.referencia.texto,
            position: "insideBottomLeft",
            fontSize: 11,
            fill: COR.referencia,
          }}
        />
      )}
      <Tooltip
        {...TOOLTIP}
        cursor={painel.linha ? undefined : { fill: "rgb(var(--navy-800))" }}
        formatter={(v, nome) => [painel.valor(Number(v)), String(nome)]}
      />
    </>
  );
  return (
    <section className="min-w-0">
      <div className="mb-2 flex flex-wrap items-center gap-x-5 gap-y-1">
        <h4 className="text-sm font-medium text-zinc-100">{painel.titulo}</h4>
        {painel.series.length > 1 && (
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-300">
            {painel.series.map((s) => (
              <li key={s.chave} className="flex items-center gap-1.5">
                <span
                  aria-hidden
                  className="h-2.5 w-2.5 rounded-sm"
                  style={{ backgroundColor: s.cor }}
                />
                {s.nome}
              </li>
            ))}
          </ul>
        )}
      </div>
      <ResponsiveContainer width="100%" height={altura}>
        {painel.linha ? (
          <LineChart {...comum}>
            {base}
            {painel.series.map((s) => (
              <Line
                key={s.chave}
                dataKey={s.chave}
                name={s.nome}
                stroke={s.cor}
                strokeWidth={2}
                dot={{ r: 3, fill: s.cor, strokeWidth: 0 }}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        ) : (
          <BarChart {...comum} barGap={2}>
            {base}
            {painel.series.map((s) => (
              <Bar
                key={s.chave}
                dataKey={s.chave}
                name={s.nome}
                fill={s.cor}
                maxBarSize={24}
                radius={2}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        )}
      </ResponsiveContainer>
    </section>
  );
}

export default function ResultadosCard({ d }: { d: BalancosResponse }) {
  const [escolhida, setVisao] = useState<ChaveVisao>("resultado");
  const [por, setPor] = useState<"anos" | "trimestres">("anos");

  const anos: Linha[] = d.anos.map((a) => ({
    rotulo: String(a.ano),
    receita: a.receita,
    lucro: a.lucro,
    cotacao: a.cotacao,
    fco: a.fco,
    fci: a.fci,
    fcf: a.fcf,
    patrimonio: a.patrimonio,
    payout: a.indicadores.payout ?? null,
    dy: a.indicadores.dy ?? null,
  }));
  const trimestres: Linha[] = d.trimestres.slice(-12).map((t) => {
    const [ano, tri] = t.trimestre.split("T");
    return { rotulo: `${tri}T${ano.slice(2)}`, receita: t.receita, lucro: t.lucro, margem: t.margem_liquida };
  });

  const opcoes = (Object.keys(VISOES) as ChaveVisao[]).filter((v) =>
    VISOES[v].paineis.some((p) => temDado(p, anos)),
  );
  if (!opcoes.length) return null;
  const chave = opcoes.includes(escolhida) ? escolhida : opcoes[0];
  const visao = VISOES[chave];
  const podeTrimestre = !!visao.trimestral && trimestres.length > 0;
  const dados = podeTrimestre && por === "trimestres" ? trimestres : anos;
  const paineis = visao.paineis.filter(
    (p) => temDado(p, dados) && (!p.soTrimestre || dados === trimestres),
  );
  const ultimo = d.anos[d.anos.length - 1];

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="eyebrow">Balanços da empresa</h3>
        {podeTrimestre && (
          <Segmented
            rotulo="Agrupar resultados"
            valor={por}
            onChange={setPor}
            opcoes={[
              ["anos", "Por ano"],
              ["trimestres", "Por trimestre"],
            ]}
          />
        )}
      </div>
      <Escolha
        rotulo="O que mostrar"
        valor={chave}
        onChange={setVisao}
        opcoes={opcoes.map((v) => [v, VISOES[v].nome] as const)}
      />
      <div className="mt-5 space-y-5">
        {paineis.map((p) => (
          <Grafico
            key={p.titulo}
            painel={p}
            dados={dados}
            altura={p.soTrimestre ? 140 : dados === trimestres || paineis.length < 2 ? 280 : 180}
          />
        ))}
      </div>
      <p className="mt-3 text-xs leading-relaxed text-zinc-400">
        {visao.nota}
        {chave === "resultado" &&
          dados === anos &&
          ultimo?.crescimento_receita_5a != null &&
          ` Nos 5 anos até ${ultimo.ano}, a receita variou ${pctSinal(ultimo.crescimento_receita_5a)} ao ano${
            ultimo.crescimento_lucro_5a != null
              ? ` e o lucro, ${pctSinal(ultimo.crescimento_lucro_5a)} ao ano`
              : ""
          }.`}
      </p>
    </Card>
  );
}
