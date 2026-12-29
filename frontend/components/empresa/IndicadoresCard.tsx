"use client";

import { useState } from "react";
import { Empresa } from "@/types/empresa";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { brl, brlCompacto, num, pct, pctSinal, VAZIO } from "./formato";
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
      nome: `Lucro por ${papel}`,
      valor: brl(i?.lpa),
      explica: `Lucro do ano dividido pelo número de ${papel === "cota" ? "cotas" : "ações"}.`,
    },
    {
      nome: "Crescimento do lucro",
      valor: pctSinal(i?.eps_growth),
      explica: `Quanto o lucro por ${papel} mudou em relação ao período anterior.`,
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
      explica: "Alta quando a média de 50 dias está acima da média de 200 dias.",
    },
    { nome: "Média de 50 dias", valor: brl(t?.ma50), explica: "Preço médio recente." },
    { nome: "Média de 200 dias", valor: brl(t?.ma200), explica: "Preço médio de longo prazo." },
    // O bloco de rentabilidade já traz esses prazos, contados de outro jeito: um só na tela.
    ...(e.rentabilidade
      ? []
      : [
          {
            nome: "Últimos 3 meses",
            valor: pctSinal(t?.momentum_3m),
            explica: "Variação do preço.",
          },
          {
            nome: "Últimos 12 meses",
            valor: pctSinal(t?.momentum_12m),
            explica: "Variação do preço.",
          },
        ]),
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

/** Complementares, por assunto. Só entra o que a API mandou preenchido. */
function complementares(e: Empresa): { titulo: string; itens: Item[] }[] {
  const x = e.indicadores_extras;
  const papel = e.tipo === "FII" ? "cota" : "ação";
  return [
    {
      titulo: "Preço frente ao negócio",
      itens: [
        {
          nome: `Valor patrimonial por ${papel}`,
          valor: brl(x?.vpa),
          explica: `Patrimônio dividido pelo número de ${papel === "cota" ? "cotas" : "ações"}.`,
        },
        {
          nome: "PSR",
          valor: num(x?.psr),
          explica: "Valor de mercado dividido pela receita de um ano.",
        },
        {
          nome: "EV / EBITDA",
          valor: comX(x?.ev_ebitda),
          explica: "Valor da empresa, com as dívidas, frente à geração de caixa de um ano.",
        },
      ],
    },
    {
      titulo: "Margens e eficiência",
      itens: [
        {
          nome: "Margem bruta",
          valor: pct(x?.margem_bruta),
          explica: "O que sobra da receita depois do custo de produzir.",
        },
        {
          nome: "Margem EBITDA",
          valor: pct(x?.margem_ebitda),
          explica: "Parte da receita que vira geração de caixa da operação.",
        },
        {
          nome: "Margem operacional",
          valor: pct(x?.margem_operacional),
          explica: "O que sobra da receita depois das despesas da operação.",
        },
        {
          nome: "Margem líquida",
          valor: pct(x?.margem_liquida),
          explica: "Parte da receita que vira lucro no fim da conta.",
        },
        {
          nome: "ROA",
          valor: pct(x?.roa),
          explica: "Resultado gerado para cada R$ 100 de bens e recursos da empresa.",
        },
        {
          nome: "Crescimento da receita",
          valor: pctSinal(x?.crescimento_receita),
          explica: "Quanto a receita mudou em relação ao mesmo período do ano anterior.",
        },
      ],
    },
    {
      titulo: "Dívida e caixa",
      itens: [
        {
          nome: "Dívida bruta",
          valor: brlCompacto(x?.divida_bruta),
          explica: "Total de empréstimos e financiamentos.",
        },
        { nome: "Caixa", valor: brlCompacto(x?.caixa), explica: "Dinheiro disponível." },
        {
          nome: "Dívida líquida",
          valor: brlCompacto(x?.divida_liquida),
          explica: "Dívida menos o caixa. Negativa quando há mais dinheiro que dívida.",
        },
        {
          nome: "Dívida líquida / EBITDA",
          valor: comX(x?.divida_liquida_ebitda),
          explica: "Anos de geração de caixa para quitar a dívida, já usando o caixa.",
        },
        {
          nome: "Dívida bruta / patrimônio",
          valor: comX(x?.divida_bruta_patrimonio),
          explica: "Quanto deve para cada R$ 1 de patrimônio.",
        },
        {
          nome: "Liquidez corrente",
          valor: num(x?.liquidez_corrente),
          explica: "Recursos de curto prazo para cada R$ 1 de contas de curto prazo.",
        },
      ],
    },
    {
      titulo: "Tamanho e resultados",
      itens: [
        {
          nome: "Valor de mercado",
          valor: brlCompacto(x?.valor_mercado),
          explica: `Quanto vale somando ${papel === "cota" ? "todas as cotas" : "todas as ações"}.`,
        },
        {
          nome: "Receita em 12 meses",
          valor: brlCompacto(x?.receita_12m),
          explica: "Total de vendas no período.",
        },
        {
          nome: "EBITDA em 12 meses",
          valor: brlCompacto(x?.ebitda_12m),
          explica: "Resultado da operação antes de juros, impostos e depreciação.",
        },
        {
          nome: "Lucro em 12 meses",
          valor: brlCompacto(x?.lucro_12m),
          explica: "O que sobrou depois de todas as contas.",
        },
        {
          nome: "Volume médio por dia",
          valor: brlCompacto(x?.volume_financeiro_medio),
          explica: "Dinheiro negociado por dia. Quanto maior, mais fácil comprar ou vender.",
        },
      ],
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

  // Em fundos, muito indicador de empresa não se aplica: só entra o que veio preenchido,
  // e P/L e ROE vão para o fim, porque pouco dizem sobre um FII.
  // Nas ações o que falta aparece com travessão, para ficar claro que não há dado.
  let fund = fundamentos(empresa);
  if (empresa.tipo === "FII") {
    const secundario = (i: Item) => (i.nome === "P/L" || i.nome === "ROE" ? 1 : 0);
    fund = fund
      .filter((i) => i.valor !== VAZIO)
      .sort((a, b) => secundario(a) - secundario(b));
  }
  const grupos = [
    ...complementares(empresa),
    { titulo: "Comportamento do preço", itens: tecnicos(empresa) },
  ]
    .map((g) => ({ ...g, itens: g.itens.filter((i) => i.valor !== VAZIO) }))
    .filter((g) => g.itens.length > 0);

  if (fund.every((i) => i.valor === VAZIO) && !grupos.length) {
    return (
      <Card titulo="Indicadores">
        <Vazio>Ainda não há indicadores disponíveis para este ativo.</Vazio>
      </Card>
    );
  }

  const temMais = fund.length > 4 || grupos.length > 0;
  return (
    <Card titulo="Indicadores">
      <div id="lista-indicadores" className="space-y-6">
        <Lista itens={todos ? fund : fund.slice(0, 4)} />
        {todos &&
          grupos.map((g) => (
            <section key={g.titulo}>
              <h3 className="eyebrow mb-3">{g.titulo}</h3>
              <Lista itens={g.itens} />
            </section>
          ))}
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
