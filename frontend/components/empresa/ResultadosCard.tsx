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
import Abas from "./Abas";
import { Recolhido } from "./Estados";
import { brl, brlCompacto, compacto, num, pct, pctSinal } from "./formato";

type Linha = { rotulo: string } & Record<string, string | number | null>;
type Serie = { chave: string; nome: string; cor: string };
type Painel = {
  titulo: string;
  /** Como ler o gráfico, junto do título. */
  leitura?: string;
  /** O que os números significam, logo abaixo do gráfico. */
  nota?: string;
  series: Serie[];
  linha?: boolean;
  referencia?: { y: number; texto: string };
  /** Só na visão por trimestre: por ano, já está no histórico de indicadores. */
  soTrimestre?: boolean;
  eixo: (v: number) => string;
  valor: (v: number) => string;
};
type Visao = { nome: string; nota?: string; paineis: Painel[]; trimestral?: boolean };
type ChaveVisao = "resultado" | "cotacao" | "caixa" | "patrimonio" | "payout";

const [AZUL, LARANJA, VERDE_AGUA] = [COR.principal, CATEGORIAS[1], CATEGORIAS[2]];
const reais = { eixo: compacto, valor: (v: number) => brlCompacto(v) };
const percentual = { eixo: (v: number) => `${num(v, 0)}%`, valor: (v: number) => pct(v) };

// Medidas de escala diferente ficam em gráficos separados, lado a lado e com o mesmo
// período destacado nos dois: dois eixos no mesmo gráfico sugerem uma relação que depende
// só da escala escolhida.
const VISOES: Record<ChaveVisao, Visao> = {
  resultado: {
    nome: "Receita e lucro",
    trimestral: true,
    paineis: [
      {
        titulo: "Receita e lucro",
        nota: "Receita é tudo o que entrou; lucro é o que sobrou depois de todas as contas.",
        series: [
          { chave: "receita", nome: "Receita", cor: AZUL },
          { chave: "lucro", nome: "Lucro", cor: LARANJA },
        ],
        ...reais,
      },
      {
        titulo: "Margem líquida",
        nota: "Quanto sobrou de lucro de cada R$ 100 de receita.",
        series: [{ chave: "margem", nome: "Margem líquida", cor: LARANJA }],
        linha: true,
        soTrimestre: true,
        ...percentual,
      },
    ],
  },
  cotacao: {
    nome: "Lucro e cotação",
    nota: "Compare a direção dos dois ao longo dos anos.",
    paineis: [
      {
        titulo: "Lucro",
        nota: "O que sobrou no ano depois de todas as contas.",
        series: [{ chave: "lucro", nome: "Lucro", cor: LARANJA }],
        ...reais,
      },
      {
        titulo: "Cotação",
        nota: "A cotação é a do fim de cada ano.",
        series: [{ chave: "cotacao", nome: "Cotação", cor: AZUL }],
        linha: true,
        eixo: (v) => num(v, 0),
        valor: (v) => brl(v),
      },
    ],
  },
  caixa: {
    nome: "Fluxo de caixa",
    paineis: [
      {
        titulo: "Entrada e saída de dinheiro",
        leitura: "Acima da linha do zero, entrou dinheiro. Abaixo, saiu.",
        nota: "Operação é o dinheiro que o negócio gerou. Investimento costuma ser negativo, porque é dinheiro gasto para crescer. Financiamento reúne empréstimos, pagamento de dívidas e dividendos.",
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
    paineis: [
      {
        titulo: "Patrimônio dos sócios",
        nota: "Patrimônio é o que sobra para os sócios quando se tira tudo o que a empresa deve.",
        series: [{ chave: "patrimonio", nome: "Patrimônio", cor: AZUL }],
        ...reais,
      },
    ],
  },
  payout: {
    nome: "Payout e dividendos",
    paineis: [
      {
        titulo: "Payout",
        nota: "Payout é a parte do lucro distribuída. Acima de 100%, a empresa pagou mais do que lucrou no ano. No payout, ano sem barra teve prejuízo ou está sem dado.",
        series: [{ chave: "payout", nome: "Payout", cor: LARANJA }],
        referencia: { y: 100, texto: "Todo o lucro (100%)" },
        ...percentual,
      },
      {
        titulo: "Dividend yield",
        nota: "Dividend yield é quanto foi pago em dividendos no ano, em relação ao preço da ação.",
        series: [{ chave: "dy", nome: "Dividend yield", cor: AZUL }],
        ...percentual,
      },
    ],
  },
};

const temDado = (p: Painel, dados: Linha[]) =>
  p.series.some((s) => dados.some((d) => d[s.chave] != null));

function Grafico({
  painel,
  dados,
  alto,
  nota,
}: {
  painel: Painel;
  dados: Linha[];
  alto: boolean;
  nota?: string;
}) {
  const comum = {
    data: dados,
    // Passar por um período destaca o mesmo no gráfico vizinho.
    syncId: "resultados",
    "aria-label": painel.titulo,
    margin: { top: 8, right: 12, left: 0, bottom: 0 },
  };
  const base = (
    <>
      <CartesianGrid {...GRADE} />
      <XAxis dataKey="rotulo" {...EIXO} minTickGap={6} />
      <YAxis {...EIXO} width={52} tickFormatter={painel.eixo} />
      <ReferenceLine y={0} stroke="rgb(var(--navy-400))" strokeWidth={1.5} />
      {painel.referencia && (
        <ReferenceLine
          y={painel.referencia.y}
          stroke={COR.referencia}
          strokeDasharray="5 4"
          // Sem isso a linha some quando nenhum ano chega a 100%.
          ifOverflow="extendDomain"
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
    <section className="flex min-w-0 flex-col">
      <header className="mb-3">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
          <h3 className="text-base font-semibold text-zinc-50">{painel.titulo}</h3>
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
        {painel.leitura && <p className="mt-1 text-[13px] text-zinc-300">{painel.leitura}</p>}
      </header>
      <div className={alto ? "h-64 lg:h-[330px]" : "h-60 lg:h-64"}>
        <ResponsiveContainer width="100%" height="100%">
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
      </div>
      {nota && <p className="mt-3 max-w-3xl text-xs leading-relaxed text-zinc-400">{nota}</p>}
    </section>
  );
}

/** Os números do gráfico, do período mais novo ao mais antigo. */
function Valores({
  paineis,
  dados,
  periodo,
}: {
  paineis: Painel[];
  dados: Linha[];
  periodo: string;
}) {
  const colunas = paineis.flatMap((p) => p.series.map((s) => ({ ...s, valor: p.valor })));
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="text-zinc-400">
            <th scope="col" className="py-1.5 pr-3 text-left font-medium">
              {periodo}
            </th>
            {colunas.map((c) => (
              <th key={c.chave} scope="col" className="py-1.5 pl-2 text-right sm:pl-3 font-medium">
                {c.nome}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[...dados].reverse().map((d) => (
            <tr key={d.rotulo} className="border-t border-line">
              <th scope="row" className="py-1.5 pr-3 text-left font-medium text-zinc-300">
                {d.rotulo}
              </th>
              {colunas.map((c) => {
                const v = d[c.chave] as number | null;
                return (
                  <td
                    key={c.chave}
                    className={`whitespace-nowrap py-1.5 pl-2 text-right sm:pl-3 ${
                      v == null ? "text-zinc-400" : v < 0 ? "text-down" : "text-zinc-100"
                    }`}
                  >
                    {v == null ? "—" : c.valor(v)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const PAINEL = "painel-resultados";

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
    return {
      rotulo: `${tri}T${ano.slice(2)}`,
      receita: t.receita,
      lucro: t.lucro,
      margem: t.margem_liquida,
    };
  });

  const opcoes = (Object.keys(VISOES) as ChaveVisao[]).filter((v) =>
    VISOES[v].paineis.some((p) => temDado(p, anos)),
  );
  if (!opcoes.length) return null;
  const chave = opcoes.includes(escolhida) ? escolhida : opcoes[0];
  const visao = VISOES[chave];
  const podeTrimestre = !!visao.trimestral && trimestres.length > 0;
  const porTrimestre = podeTrimestre && por === "trimestres";
  const dados = porTrimestre ? trimestres : anos;
  const paineis = visao.paineis.filter(
    (p) => temDado(p, dados) && (!p.soTrimestre || porTrimestre),
  );
  const unico = paineis.length === 1;
  const ultimo = d.anos[d.anos.length - 1];

  const crescimento =
    chave === "resultado" && !porTrimestre && ultimo?.crescimento_receita_5a != null
      ? ` Nos 5 anos até ${ultimo.ano}, a receita variou ${pctSinal(ultimo.crescimento_receita_5a)} ao ano${
          ultimo.crescimento_lucro_5a != null
            ? ` e o lucro, ${pctSinal(ultimo.crescimento_lucro_5a)} ao ano`
            : ""
        }.`
      : "";
  const valores = (
    <Valores paineis={paineis} dados={dados} periodo={porTrimestre ? "Trimestre" : "Ano"} />
  );

  return (
    <Card className="!pt-1">
      <Abas
        rotulo="Balanços da empresa"
        painel={PAINEL}
        valor={chave}
        onChange={setVisao}
        opcoes={opcoes.map((v) => [v, VISOES[v].nome] as const)}
      />
      <div id={PAINEL} role="tabpanel" aria-labelledby={`${PAINEL}-aba-${chave}`}>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 py-4 sm:min-h-[68px]">
          <p className="text-[13px] text-zinc-400">
            Balanços da empresa por {porTrimestre ? "trimestre" : "ano"}, de {dados[0].rotulo} a{" "}
            {dados[dados.length - 1].rotulo}
          </p>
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

        <div
          className={`grid gap-x-10 gap-y-8 ${
            unico ? "lg:grid-cols-[minmax(0,1fr)_auto]" : "lg:grid-cols-2"
          }`}
        >
          {paineis.map((p, i) => (
            <Grafico
              key={p.titulo}
              painel={p}
              dados={dados}
              alto={unico}
              nota={i === 0 && p.nota ? p.nota + crescimento : p.nota}
            />
          ))}
          {/* Com um gráfico só, os números ocupam o espaço ao lado; com dois, abrem abaixo. */}
          {unico && <div className="hidden min-w-[250px] lg:block">{valores}</div>}
        </div>
        {visao.nota && <p className="mt-4 text-[13px] text-zinc-300">{visao.nota}</p>}
        <div className={`mt-3 ${unico ? "lg:hidden" : ""}`}>
          <Recolhido titulo={`Ver valores por ${porTrimestre ? "trimestre" : "ano"}`}>
            {valores}
          </Recolhido>
        </div>
      </div>
    </Card>
  );
}
