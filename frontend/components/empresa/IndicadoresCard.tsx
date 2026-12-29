"use client";

import { useState } from "react";
import { Empresa } from "@/types/empresa";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { brl, num, pct, pctSinal, VAZIO } from "./formato";
import { Vazio } from "./Estados";

type Item = { nome: string; valor: string; explica: string };

const comX = (v: number | null | undefined) => (v == null ? VAZIO : `${num(v, 1)}x`);

/** Os quatro primeiros são os essenciais; o resto aparece em "Ver todos". */
function fundamentos(e: Empresa): Item[] {
  const i = e.indicadores;
  const papel = e.tipo === "FII" ? "cota" : "ação";
  const div = e.valuation?.div_estimado;
  return [
    {
      nome: "Dividend yield",
      valor: pct(i?.dy),
      explica: `Quanto pagou em dividendos em um ano, em relação ao preço da ${papel}.`,
    },
    {
      nome: "P/VP",
      valor: num(i?.pvp),
      explica: "Preço dividido pelo patrimônio. Abaixo de 1, custa menos que o valor contábil.",
    },
    {
      nome: "P/L",
      valor: num(i?.pl, 1),
      explica: "Preço dividido pelo lucro anual. Mostra em quantos anos de lucro o preço se paga.",
    },
    {
      nome: "ROE",
      valor: pct(i?.roe),
      explica: "Lucro gerado para cada R$ 100 de patrimônio dos sócios.",
    },
    {
      nome: "Dividendo estimado",
      valor: brl(div),
      explica: `Quanto cada ${papel} pagaria em um ano se o ritmo atual continuasse.`,
    },
    {
      nome: "Payout",
      valor: pct(i?.payout),
      explica: "Parte do lucro distribuída aos sócios. Acima de 100%, pagou mais do que lucrou.",
    },
    {
      nome: "Dívida / EBITDA",
      valor: comX(i?.divida_ebitda),
      explica: "Quantos anos de geração de caixa seriam precisos para quitar a dívida.",
    },
    {
      nome: "Lucro por ação",
      valor: brl(i?.lpa),
      explica: "Lucro da empresa no ano dividido pelo número de ações.",
    },
    {
      nome: "Crescimento do lucro",
      valor: pctSinal(i?.eps_growth),
      explica: "Quanto o lucro por ação mudou em relação ao período anterior.",
    },
    {
      nome: "Beta",
      valor: num(i?.beta),
      explica: "O quanto oscila perto do mercado. Acima de 1, costuma balançar mais que a bolsa.",
    },
  ];
}

function tecnicos(e: Empresa): Item[] {
  const t = e.tecnico;
  return [
    {
      nome: "Tendência",
      valor: t?.tendencia === "ALTA" ? "Alta" : t?.tendencia === "BAIXA" ? "Baixa" : VAZIO,
      explica: "Direção do preço, comparada com a média longa.",
    },
    { nome: "Média de 50 dias", valor: brl(t?.ma50), explica: "Preço médio recente." },
    { nome: "Média de 200 dias", valor: brl(t?.ma200), explica: "Preço médio de longo prazo." },
    { nome: "Últimos 3 meses", valor: pctSinal(t?.momentum_3m), explica: "Variação do preço." },
    { nome: "Últimos 12 meses", valor: pctSinal(t?.momentum_12m), explica: "Variação do preço." },
    {
      nome: "Suporte",
      valor: brl(t?.suporte),
      explica: "Região em que o preço parou de cair recentemente.",
    },
    {
      nome: "Resistência",
      valor: brl(t?.resistencia),
      explica: "Região em que o preço parou de subir recentemente.",
    },
  ];
}

function Lista({ itens }: { itens: Item[] }) {
  return (
    <dl className="grid gap-x-8 sm:grid-cols-2">
      {itens.map((i) => (
        <div
          key={i.nome}
          className="grid grid-cols-[minmax(0,1fr)_auto] content-start gap-x-4 border-t border-line py-3.5"
        >
          <dt className="text-sm font-medium text-zinc-100">{i.nome}</dt>
          <dd className="text-right text-base font-semibold tabular-nums text-zinc-50">
            {i.valor}
          </dd>
          <dd className="col-span-2 mt-1 text-[13px] leading-relaxed text-zinc-400">
            {i.explica}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export default function IndicadoresCard({ empresa }: { empresa: Empresa }) {
  const [todos, setTodos] = useState(false);

  // Em fundos, P/L, ROE e afins não se aplicam: só entra o que veio preenchido.
  // Nas ações o que falta aparece com travessão, para ficar claro que não há dado.
  let fund = fundamentos(empresa);
  if (empresa.tipo === "FII") fund = fund.filter((i) => i.valor !== VAZIO);
  const tec = tecnicos(empresa).filter((i) => i.valor !== VAZIO);

  if (fund.every((i) => i.valor === VAZIO) && !tec.length) {
    return (
      <Card titulo="Indicadores">
        <Vazio>Ainda não há indicadores disponíveis para este ativo.</Vazio>
      </Card>
    );
  }

  const temMais = fund.length > 4 || tec.length > 0;
  return (
    <Card titulo="Indicadores">
      <div id="lista-indicadores" className="space-y-6">
        <Lista itens={todos ? fund : fund.slice(0, 4)} />
        {todos && tec.length > 0 && (
          <section>
            <h3 className="eyebrow mb-3">Comportamento do preço</h3>
            <Lista itens={tec} />
          </section>
        )}
      </div>
      {temMais && (
        <Button
          className="mt-3 w-full sm:w-auto"
          aria-expanded={todos}
          aria-controls="lista-indicadores"
          onClick={() => setTodos(!todos)}
        >
          {todos ? "Ver menos" : "Ver todos os indicadores"}
        </Button>
      )}
    </Card>
  );
}
