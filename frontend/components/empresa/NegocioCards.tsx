import { BalancoAtual, Empresa } from "@/types/empresa";
import Card from "@/components/ui/Card";
import Barra from "./Barra";
import { brlCompacto, pct } from "./formato";

type V = number | null | undefined;

/** Receita, etapas e lucro na mesma escala: a barra já é a margem. */
function ReceitaAoLucro({
  receita,
  etapas,
  fii,
}: {
  receita: V;
  etapas: { rotulo: string; valor: V; margem: V }[];
  fii: boolean;
}) {
  const validas = etapas.flatMap((e) => (e.valor == null ? [] : [{ ...e, valor: e.valor }]));
  if (!receita && !validas.length) return null;
  const max = Math.max(receita ?? 0, ...validas.map((e) => e.valor));
  // O lucro de um fundo inclui reavaliação e pode passar da receita: margem não diz nada.
  const comMargem = !fii && receita != null && receita > 0;
  return (
    <Card titulo={fii ? "Receita e lucro em 12 meses" : "Da receita ao lucro, em 12 meses"}>
      <div className="space-y-3.5">
        {receita != null && (
          <Barra
            rotulo="Receita"
            texto={brlCompacto(receita)}
            valor={receita}
            max={max}
            cor="bg-zinc-500"
          />
        )}
        {validas.map((e) => (
          <Barra
            key={e.rotulo}
            rotulo={e.rotulo}
            texto={
              comMargem
                ? `${brlCompacto(e.valor)} · ${pct(e.margem ?? (e.valor / receita) * 100)}`
                : brlCompacto(e.valor)
            }
            valor={e.valor}
            max={max}
          />
        ))}
      </div>
      <p className="mt-4 text-xs leading-relaxed text-zinc-400">
        {comMargem
          ? "A porcentagem é a margem: de cada R$ 100 que entram, quanto resta em cada etapa das contas."
          : "Receita é tudo o que entrou."}
        {fii &&
          " O lucro de um fundo pode incluir a reavaliação dos imóveis e passar da receita."}
        {validas.some((e) => e.rotulo === "EBITDA") &&
          " EBITDA é o resultado antes de juros, impostos e depreciação."}
      </p>
    </Card>
  );
}

function DividaCaixa({ divida, caixa }: { divida: V; caixa: V }) {
  if (!divida || divida <= 0) return null;
  const parte = caixa != null && caixa >= 0 && caixa <= divida ? (caixa / divida) * 100 : null;
  const liquida = caixa != null ? divida - caixa : null;
  return (
    <Card titulo="Dívida e caixa">
      {parte == null || liquida == null ? (
        <div className="space-y-3.5">
          <Barra
            rotulo="Dívida"
            texto={brlCompacto(divida)}
            valor={divida}
            max={Math.max(divida, caixa ?? 0)}
          />
          {caixa != null && (
            <Barra
              rotulo="Dinheiro em caixa"
              texto={brlCompacto(caixa)}
              valor={caixa}
              max={Math.max(divida, caixa)}
              cor="bg-zinc-400"
            />
          )}
        </div>
      ) : (
        <>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[13px] text-zinc-300">Dívida total</span>
            <span className="text-2xl font-semibold tabular-nums tracking-tight text-zinc-50">
              {brlCompacto(divida)}
            </span>
          </div>
          <div className="mt-3 flex h-6 gap-0.5 overflow-hidden rounded" aria-hidden>
            <div className="bg-zinc-400" style={{ width: `${parte}%` }} />
            <div className="flex-1 bg-brand-500" />
          </div>
          <dl className="mt-3 space-y-2 text-[13px]">
            {[
              { nome: "O caixa de hoje cobre", valor: caixa, p: parte, cor: "bg-zinc-400" },
              { nome: "Falta (dívida líquida)", valor: liquida, p: 100 - parte, cor: "bg-brand-500" },
            ].map((i) => (
              <div key={i.nome} className="flex items-center gap-2">
                <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-sm ${i.cor}`} />
                <dt className="mr-auto text-zinc-300">{i.nome}</dt>
                <dd className="whitespace-nowrap font-semibold tabular-nums text-zinc-50">
                  {brlCompacto(i.valor)} · {pct(i.p, 0)}
                </dd>
              </div>
            ))}
          </dl>
        </>
      )}
      <p className="mt-4 text-xs leading-relaxed text-zinc-400">
        {liquida != null && liquida < 0
          ? "A empresa tem mais dinheiro em caixa do que dívida."
          : "Dívida líquida é a dívida menos o dinheiro em caixa."}
      </p>
    </Card>
  );
}

/** Bloco sem dado some: banco não tem dívida comparável e FII não tem margem. */
export default function NegocioCards({
  empresa,
  atual,
}: {
  empresa: Empresa;
  /** Últimos 12 meses pela CVM. Quando existe, vale no lugar dos dados do Yahoo: as duas
   *  fontes medem receita e dívida de jeitos diferentes, e misturar confundiria. */
  atual: BalancoAtual | null | undefined;
}) {
  const x = empresa.indicadores_extras;
  if (!atual && !x) return null;
  const fii = empresa.tipo === "FII";
  const receita = atual ? atual.receita : x?.receita_12m;
  const c = atual?.indicadores;
  const margens = c
    ? { bruta: c.margem_bruta, ebitda: c.margem_ebitda, ebit: c.margem_ebit, liquida: c.margem_liquida }
    : {
        bruta: x?.margem_bruta,
        ebitda: x?.margem_ebitda,
        ebit: x?.margem_operacional,
        liquida: x?.margem_liquida,
      };
  const peloPercentual = (margem: V) =>
    receita == null || margem == null || fii ? null : (receita * margem) / 100;
  return (
    <div className="grid gap-6 empty:hidden md:grid-cols-[repeat(auto-fit,minmax(320px,1fr))]">
      <ReceitaAoLucro
        fii={fii}
        receita={receita}
        etapas={[
          {
            rotulo: "Lucro bruto",
            valor: peloPercentual(margens.bruta),
            margem: margens.bruta,
          },
          {
            rotulo: "EBITDA",
            valor: atual ? atual.ebitda : x?.ebitda_12m,
            margem: margens.ebitda,
          },
          {
            rotulo: "Lucro operacional",
            valor: atual ? atual.ebit : peloPercentual(margens.ebit),
            margem: margens.ebit,
          },
          {
            rotulo: "Lucro final",
            valor: atual ? atual.lucro : x?.lucro_12m,
            margem: margens.liquida,
          },
        ]}
      />
      <DividaCaixa
        divida={atual ? atual.divida_bruta : x?.divida_bruta}
        caixa={atual ? atual.caixa : x?.caixa}
      />
    </div>
  );
}
