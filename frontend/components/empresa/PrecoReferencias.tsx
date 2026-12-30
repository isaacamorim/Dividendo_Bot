"use client";

import { ReactNode, useState } from "react";
import { Empresa, MetodoPreco, Periodo, PrecosResponse } from "@/types/empresa";
import { useApi } from "@/hooks/useApi";
import Card from "@/components/ui/Card";
import Segmented from "@/components/ui/Segmented";
import { Vazio } from "./Estados";
import { brl, corVar, num, pct } from "./formato";
import { PERIODOS } from "./GraficoPreco";

const METODOS: { metodo: MetodoPreco; nome: string; curto: string }[] = [
  { metodo: "ddm", nome: "Pelos dividendos", curto: "Dividendos" },
  { metodo: "pl_justo", nome: "Pelo P/L típico do setor", curto: "P/L do setor" },
  { metodo: "graham", nome: "Pelo lucro e patrimônio (Graham)", curto: "Graham" },
];

const NO_PERIODO: Record<Periodo, string> = {
  "1m": "1 mês",
  "6m": "6 meses",
  "1a": "52 semanas",
  "5a": "5 anos",
  max: "todo o histórico",
};

type Referencia = {
  id: string;
  /** Nome completo, no painel. */
  nome: string;
  /** Nome curto, no gráfico. */
  curto: string;
  texto: string;
  /** Um valor é um ponto; dois são um intervalo. */
  valores: number[];
  marca: string;
};

/** Escala com marcas redondas que cobre todos os valores. */
function escala(valores: number[]) {
  const min = Math.min(...valores);
  const max = Math.max(...valores);
  const amplitude = max - min || max * 0.1;
  const base = 10 ** Math.floor(Math.log10(amplitude / 5));
  const passo = base * ([1, 2, 5].find((m) => amplitude / (base * m) <= 5) ?? 10);
  const de = Math.floor(min / passo) * passo;
  const partes = Math.max(1, Math.ceil((max - de) / passo - 1e-9));
  return {
    pos: (v: number) => ((v - de) / (partes * passo)) * 100,
    marcas: Array.from({ length: partes + 1 }, (_, i) => de + i * passo),
    casas: passo < 1 ? 2 : 0,
  };
}

/** A mesma marca aparece no gráfico e no painel, para ligar um ao outro. */
const Marca = ({ cls }: { cls: string }) => <span aria-hidden className={`block ${cls}`} />;

const posCls = "absolute top-1/2 -translate-x-1/2 -translate-y-1/2";
// Área das marcas: tudo que usa a escala precisa das mesmas margens.
const areaCls = "left-3 right-3 sm:left-[116px]";

function Regua({
  referencias,
  preco,
  justo,
  diferenca,
}: {
  referencias: Referencia[];
  preco: number;
  justo: number | null;
  diferenca: string | null;
}) {
  const { pos, marcas, casas } = escala(referencias.flatMap((r) => r.valores));
  const noPreco = pos(preco);
  return (
    // Os mesmos dados estão em texto no painel ao lado.
    <div aria-hidden className="relative rounded-md border border-line bg-surface p-4 tabular-nums">
      <div className="relative h-7">
        <div className={`absolute inset-y-0 ${areaCls}`}>
          {/* Desloca pela própria posição: nunca sai pelas bordas. */}
          <span
            className="absolute top-0 whitespace-nowrap rounded bg-brand-600 px-2 py-1 text-xs font-semibold leading-tight text-white"
            style={{ left: `${noPreco}%`, transform: `translateX(-${noPreco}%)` }}
          >
            Hoje {brl(preco)}
          </span>
        </div>
      </div>

      <div className="relative">
        <div className={`absolute inset-y-0 ${areaCls}`}>
          {marcas.map((m) => (
            <span
              key={m}
              className="absolute inset-y-0 w-px -translate-x-1/2 bg-line"
              style={{ left: `${pos(m)}%` }}
            />
          ))}
          <span
            className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-brand-500"
            style={{ left: `${noPreco}%` }}
          />
        </div>

        {referencias.map((r) => {
          const ehJusto = r.id === "justo";
          const [de, ate = de] = r.valores;
          return (
            <div key={r.id} className="relative sm:flex sm:h-12 sm:items-center">
              <span
                className={`relative z-10 inline-block bg-surface pr-2 text-xs max-sm:mt-2 sm:w-[96px] ${
                  ehJusto || r.id === "atual" ? "font-semibold text-zinc-50" : "text-zinc-300"
                }`}
              >
                {r.curto}
              </span>
              <div
                className="relative h-8 max-sm:mx-3 sm:absolute sm:inset-y-0 sm:left-[116px] sm:right-3 sm:h-auto"
              >
                {ehJusto && justo != null && diferenca && (
                  <>
                    <span
                      className="absolute top-1/2 h-1 -translate-y-1/2 bg-zinc-500"
                      style={{
                        left: `${Math.min(noPreco, pos(justo))}%`,
                        width: `${Math.abs(pos(justo) - noPreco)}%`,
                      }}
                    />
                    {/* Distância curta não comporta o rótulo; o painel já a informa. */}
                    {Math.abs(pos(justo) - noPreco) > 20 && (
                      <span
                        className="absolute top-1/2 hidden whitespace-nowrap bg-surface px-1 text-[11px] font-medium leading-tight text-zinc-200 sm:block"
                        style={{
                          left: `${(noPreco + pos(justo)) / 2}%`,
                          transform: `translate(-${(noPreco + pos(justo)) / 2}%, calc(-100% - 5px))`,
                        }}
                      >
                        {diferenca}
                      </span>
                    )}
                  </>
                )}
                {r.valores.length > 1 ? (
                  <span
                    className={`absolute top-1/2 -translate-y-1/2 ${r.marca}`}
                    style={{ left: `${pos(de)}%`, width: `${pos(ate) - pos(de)}%` }}
                  />
                ) : (
                  <span className={posCls} style={{ left: `${pos(de)}%` }}>
                    <Marca cls={r.marca} />
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="relative h-6 border-t border-zinc-600">
        <div className={`absolute inset-y-0 ${areaCls}`}>
          {marcas.map((m) => (
            <span
              key={m}
              className="absolute top-2 -translate-x-1/2 whitespace-nowrap text-[11px] leading-none text-zinc-400"
              style={{ left: `${pos(m)}%` }}
            >
              {num(m, casas)}
            </span>
          ))}
        </div>
      </div>
      <p className="mt-1 text-right text-[11px] text-zinc-400">Preço em R$</p>
    </div>
  );
}

function Painel({
  referencias,
  comparacao,
}: {
  referencias: Referencia[];
  comparacao: ReactNode;
}) {
  return (
    <dl className="flex flex-col justify-between tabular-nums">
      {referencias.map((r) => {
        const icone = (
          <span className="flex w-5 shrink-0 justify-center">
            <Marca cls={r.valores.length > 1 ? `w-5 ${r.marca}` : r.marca} />
          </span>
        );
        if (r.id === "justo") {
          return (
            <div
              key={r.id}
              className="my-1 rounded-md border border-brand-500/30 bg-brand-500/10 px-3 py-3"
            >
              <dt className="flex items-center gap-2.5 text-[13px] font-medium text-zinc-200">
                {icone}
                {r.nome}
              </dt>
              <dd className="mt-1.5 pl-[30px]">
                <span className="block text-2xl font-semibold leading-tight tracking-tight text-zinc-50">
                  {r.texto}
                </span>
                <span className="mt-0.5 block text-xs text-zinc-300">{comparacao}</span>
              </dd>
            </div>
          );
        }
        return (
          <div key={r.id} className="flex items-center gap-2.5 px-3 py-2.5 text-[13px]">
            {icone}
            <dt className="mr-auto min-w-0 leading-snug text-zinc-300">{r.nome}</dt>
            <dd
              className={`text-right font-semibold text-zinc-50 ${
                r.id === "atual" ? "text-lg leading-tight" : ""
              } ${r.valores.length > 1 ? "" : "whitespace-nowrap"}`}
            >
              {r.texto}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/** O preço de hoje frente à faixa do período e às estimativas, numa escala só. */
export default function PrecoReferencias({ empresa: e }: { empresa: Empresa }) {
  const [periodo, setPeriodo] = useState<Periodo>("1a");
  // As 52 semanas já vêm com a empresa; os outros períodos saem do histórico de preços.
  const historico = useApi<PrecosResponse>(
    periodo === "1a"
      ? null
      : `/empresa/${encodeURIComponent(e.ticker)}/precos?periodo=${periodo}`,
  );

  const preco = e.preco;
  if (preco == null || preco <= 0) {
    return (
      <Card titulo="Preço e suas referências">
        <Vazio>Sem o preço atual, não dá para comparar com as referências.</Vazio>
      </Card>
    );
  }

  const { min, max } = e.faixa_52s ?? { min: null, max: null };
  const faixa52 = min != null && max != null && max > min ? [min, max] : null;
  let faixa = faixa52;
  if (periodo !== "1a") {
    const fechamentos = historico.carregando
      ? []
      : (historico.dados?.pontos ?? []).flatMap((p) => (p.fechamento == null ? [] : p.fechamento));
    // O preço de agora pode ter passado do último fechamento.
    faixa = fechamentos.length
      ? [Math.min(preco, ...fechamentos), Math.max(preco, ...fechamentos)]
      : null;
  }

  const estimado = e.valuation?.preco_justo ?? null;
  const justo = estimado != null && estimado > 0 ? estimado : null;
  const upside = justo != null ? (e.valuation?.upside ?? (justo / preco - 1) * 100) : null;
  const igual = upside != null && Math.abs(upside) < 0.5;
  const diferenca =
    upside == null || igual ? null : `${pct(Math.abs(upside))} ${upside > 0 ? "acima" : "abaixo"}`;
  const pm = e.minha_posicao?.pm;

  const referencias: Referencia[] = [
    {
      id: "atual",
      nome: "Preço atual",
      curto: "Preço atual",
      texto: brl(preco),
      valores: [preco],
      marca: "h-4 w-4 rounded-full border-2 border-surface bg-brand-500",
    },
  ];
  if (faixa) {
    referencias.push({
      id: "faixa",
      nome: `Mínima e máxima em ${NO_PERIODO[periodo]}`,
      curto: periodo === "max" ? "Histórico" : NO_PERIODO[periodo],
      texto: `${brl(faixa[0])} a ${brl(faixa[1])}`,
      valores: faixa,
      marca: "h-2.5 rounded-full bg-zinc-400",
    });
  }
  if (justo != null) {
    referencias.push({
      id: "justo",
      nome: "Preço justo estimado",
      curto: "Preço justo",
      texto: brl(justo),
      valores: [justo],
      marca: "h-3.5 w-3.5 rotate-45 rounded-[2px] bg-zinc-50",
    });
    METODOS.forEach(({ metodo, nome, curto }) => {
      const valor = e.valuation?.metodos?.[metodo];
      if (valor == null) return;
      referencias.push({
        id: metodo,
        nome,
        curto,
        texto: brl(valor),
        valores: [valor],
        marca: "h-3 w-3 rounded-full border-2 border-zinc-300 bg-surface",
      });
    });
  }
  if (pm) {
    referencias.push({
      id: "pm",
      nome: "Seu preço médio",
      curto: "Seu preço",
      texto: brl(pm),
      valores: [pm],
      marca: "h-4 w-1.5 rounded-sm bg-zinc-50",
    });
  }
  const contas = referencias.filter((r) => METODOS.some((m) => m.metodo === r.id)).length;
  const altura = faixa52 ? (preco - faixa52[0]) / (faixa52[1] - faixa52[0]) : null;

  return (
    <Card>
      <header className="flex flex-col gap-4 border-b border-line pb-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h3 className="text-base font-semibold text-zinc-50">Preço e suas referências</h3>
          <p className="mt-1 text-[13px] leading-relaxed text-zinc-400">
            O preço de hoje frente à faixa do período e às estimativas de preço justo.
          </p>
        </div>
        <Segmented
          rotulo="Período da mínima e da máxima"
          valor={periodo}
          onChange={setPeriodo}
          opcoes={PERIODOS}
          className="shrink-0"
        />
      </header>

      <div className="py-5">
        <p
          className={`font-semibold leading-snug tracking-tight text-zinc-50 ${
            upside == null ? "text-base" : "text-xl sm:text-2xl"
          }`}
        >
          {upside == null ? (
            "O bot não tem dados suficientes para estimar um preço justo para este ativo."
          ) : igual ? (
            "O preço justo estimado está praticamente igual ao preço atual."
          ) : (
            <>
              O preço justo estimado está <span className={corVar(upside)}>{diferenca}</span> do
              preço atual.
            </>
          )}
        </p>
        {altura != null && (
          <p className="mt-1.5 text-sm leading-relaxed text-zinc-300">
            Nos últimos 12 meses, o preço de hoje está{" "}
            {altura >= 0.66
              ? "mais perto da máxima."
              : altura <= 0.33
                ? "mais perto da mínima."
                : "no meio do caminho entre a mínima e a máxima."}
          </p>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Regua referencias={referencias} preco={preco} justo={justo} diferenca={diferenca} />
        <Painel
          referencias={referencias}
          comparacao={
            diferenca ? `${diferenca} do preço atual` : "Praticamente igual ao preço atual"
          }
        />
      </div>

      <p role="status" className="text-[13px] text-zinc-300 [&:not(:empty)]:mt-4">
        {historico.carregando
          ? "Buscando a mínima e a máxima do período..."
          : periodo !== "1a" && !faixa
            ? "Não conseguimos a mínima e a máxima deste período. As outras referências continuam valendo."
            : null}
      </p>

      <p className="mt-5 border-t border-line pt-4 text-xs leading-relaxed text-zinc-400">
        A linha azul marca o preço atual
        {faixa ? " e a barra cinza vai da mínima à máxima do período." : "."}
        {justo != null &&
          (contas > 1
            ? " O losango é o preço justo: a média ponderada das contas em círculo. Quanto mais distantes entre si, mais incerta a estimativa."
            : " O losango é o preço justo, uma conta do bot com base em lucro, patrimônio e dividendos.")}
        {justo != null && " É uma estimativa, não uma previsão."}
        {periodo !== "1a" &&
          faixa &&
          " Neste período, a mínima e a máxima usam fechamentos ajustados por dividendos, que podem ser menores que os preços da época."}
      </p>
    </Card>
  );
}
