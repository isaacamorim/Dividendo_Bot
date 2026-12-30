import { ReactNode } from "react";
import { Empresa, MetodoPreco } from "@/types/empresa";
import Card from "@/components/ui/Card";
import { brl, corVar, pct } from "./formato";
import { Vazio } from "./Estados";

const METODOS: [MetodoPreco, string][] = [
  ["graham", "Pelo lucro e patrimônio (Graham)"],
  ["ddm", "Pelos dividendos"],
  ["pl_justo", "Pelo P/L típico do setor"],
];

const pontoCls = "absolute top-1/2 -translate-x-1/2 -translate-y-1/2";

type Linha = { nome: string; texto: string; forte?: boolean; marca: ReactNode };

/** Todas as referências de preço numa régua só, na mesma escala em R$. */
export default function PrecoReferencias({ empresa: e }: { empresa: Empresa }) {
  const preco = e.preco;
  if (preco == null || preco <= 0) {
    return (
      <Card titulo="O preço e suas referências">
        <Vazio>Sem o preço atual, não dá para comparar com as referências.</Vazio>
      </Card>
    );
  }

  const { min, max } = e.faixa_52s ?? { min: null, max: null };
  const temFaixa = min != null && max != null && max > min;
  const justo = e.valuation?.preco_justo ?? null;
  const temJusto = justo != null && justo > 0;
  const pm = e.minha_posicao?.pm ?? null;
  const metodos = METODOS.flatMap(([m, nome]) => {
    const valor = e.valuation?.metodos?.[m];
    return valor == null || !temJusto ? [] : [{ nome, valor }];
  });

  const valores = [preco, ...metodos.map((m) => m.valor)];
  if (temFaixa) valores.push(min, max);
  if (temJusto) valores.push(justo);
  if (pm) valores.push(pm);
  const menor = Math.min(...valores);
  const amplitude = Math.max(...valores) - menor || 1;
  // De 2% a 98%, para as marcas das pontas não saírem da régua.
  const pos = (v: number) => `${2 + ((v - menor) / amplitude) * 96}%`;

  const linhas: Linha[] = [
    {
      nome: "Preço atual",
      texto: brl(preco),
      forte: true,
      marca: (
        <span
          className={`${pontoCls} h-4 w-4 rounded-full border-2 border-surface-2 bg-brand-500`}
          style={{ left: pos(preco) }}
        />
      ),
    },
  ];
  if (temFaixa) {
    linhas.push({
      nome: "Mínima e máxima em 52 semanas",
      texto: `${brl(min)} a ${brl(max)}`,
      marca: (
        <span
          className="absolute top-1/2 h-2.5 -translate-y-1/2 rounded-full bg-zinc-500"
          style={{ left: pos(min), right: `calc(100% - ${pos(max)})` }}
        />
      ),
    });
  }
  if (pm) {
    linhas.push({
      nome: "Seu preço médio",
      texto: brl(pm),
      marca: (
        <span
          className={`${pontoCls} h-4 w-1.5 rounded-sm bg-zinc-100`}
          style={{ left: pos(pm) }}
        />
      ),
    });
  }
  if (temJusto) {
    linhas.push({
      nome: "Preço justo estimado",
      texto: brl(justo),
      forte: true,
      marca: (
        <span
          className={`${pontoCls} h-3.5 w-3.5 rotate-45 rounded-[2px] bg-zinc-100`}
          style={{ left: pos(justo) }}
        />
      ),
    });
  }
  metodos.forEach((m) =>
    linhas.push({
      nome: m.nome,
      texto: brl(m.valor),
      marca: (
        <span
          className={`${pontoCls} h-3 w-3 rounded-full border-2 border-zinc-300 bg-surface-2`}
          style={{ left: pos(m.valor) }}
        />
      ),
    }),
  );

  const upside = temJusto ? (e.valuation?.upside ?? (justo / preco - 1) * 100) : null;
  const altura = temFaixa ? (preco - min) / (max - min) : null;

  return (
    <Card titulo="O preço e suas referências">
      <p className="max-w-3xl text-sm leading-relaxed text-zinc-300">
        {upside == null ? (
          "O bot não tem dados suficientes para estimar um preço justo para este ativo."
        ) : Math.abs(upside) < 0.5 ? (
          "O preço justo estimado está praticamente igual ao preço atual."
        ) : (
          <>
            O preço justo estimado está{" "}
            <strong className={`font-semibold ${corVar(upside)}`}>{pct(Math.abs(upside))}</strong>{" "}
            {upside > 0 ? "acima" : "abaixo"} do preço atual.
          </>
        )}
        {altura != null &&
          ` No último ano, o preço de hoje está ${
            altura >= 0.66
              ? "mais perto da máxima."
              : altura <= 0.33
                ? "mais perto da mínima."
                : "no meio do caminho entre a mínima e a máxima."
          }`}
      </p>
      <dl className="mt-4">
        {linhas.map((l) => (
          <div
            key={l.nome}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 text-[13px] max-sm:pt-2 sm:grid-cols-[230px_minmax(0,1fr)_150px]"
          >
            <dt className={l.forte ? "font-semibold text-zinc-50" : "text-zinc-400"}>{l.nome}</dt>
            <dd
              className={`text-right tabular-nums sm:order-last ${
                l.forte ? "font-semibold text-zinc-50" : "text-zinc-200"
              }`}
            >
              {l.texto}
            </dd>
            <dd aria-hidden className="relative h-7 max-sm:col-span-2 sm:h-9">
              <span className="absolute inset-x-0 top-1/2 h-px bg-line" />
              <span
                className="absolute inset-y-0 w-px -translate-x-1/2 bg-brand-500/60"
                style={{ left: pos(preco) }}
              />
              {l.marca}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs leading-relaxed text-zinc-400">
        A linha azul marca o preço atual.
        {temJusto &&
          (metodos.length > 1
            ? " O preço justo é a média ponderada das contas em círculo; quanto mais distantes entre si, mais incerta a estimativa."
            : " Preço justo é uma conta do bot com base em lucro, patrimônio e dividendos.")}
        {temJusto && " É uma estimativa, não uma previsão."}
      </p>
    </Card>
  );
}
