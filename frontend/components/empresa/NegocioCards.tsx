import { BalancoAtual, Empresa } from "@/types/empresa";
import Card from "@/components/ui/Card";
import Barra from "./Barra";
import { brlCompacto, pct } from "./formato";

type Linha = { rotulo: string; valor: number | null | undefined };

function BlocoBarras({
  titulo,
  linhas,
  formato,
  max,
  nota,
}: {
  titulo: string;
  linhas: Linha[];
  formato: (v: number) => string;
  max?: number;
  nota: string;
}) {
  const validas = linhas.flatMap((l) => (l.valor == null ? [] : [{ ...l, valor: l.valor }]));
  if (!validas.length) return null;
  const teto = max ?? Math.max(...validas.map((l) => l.valor));
  return (
    <Card titulo={titulo}>
      <div className="space-y-3.5">
        {validas.map((l) => (
          <Barra
            key={l.rotulo}
            rotulo={l.rotulo}
            texto={formato(l.valor)}
            valor={l.valor}
            max={teto}
          />
        ))}
      </div>
      <p className="mt-4 text-xs leading-relaxed text-zinc-400">{nota}</p>
    </Card>
  );
}

/** Resultado, margens e dívida em barras. Bloco sem dado some: banco não tem dívida
 *  comparável e FII não tem margem. */
export default function NegocioCards({
  empresa,
  atual,
}: {
  empresa: Empresa;
  /** Últimos 12 meses pela CVM. Quando existe, vale no lugar dos dados do Yahoo: as duas
   *  fontes medem receita e dívida de jeitos diferentes, e misturar confundiria. */
  atual: BalancoAtual | null | undefined;
}) {
  const x = atual
    ? {
        receita_12m: atual.receita,
        ebitda_12m: atual.ebitda,
        lucro_12m: atual.lucro,
        margem_bruta: atual.indicadores.margem_bruta,
        margem_ebitda: atual.indicadores.margem_ebitda,
        margem_operacional: atual.indicadores.margem_ebit,
        margem_liquida: atual.indicadores.margem_liquida,
        divida_bruta: atual.divida_bruta,
        caixa: atual.caixa,
        divida_liquida: atual.divida_liquida,
      }
    : empresa.indicadores_extras;
  if (!x) return null;
  const devendo = x.divida_bruta != null && x.divida_bruta > 0;
  return (
    <div className="grid gap-6 empty:hidden md:grid-cols-[repeat(auto-fit,minmax(280px,1fr))]">
      <BlocoBarras
        titulo="Resultado em 12 meses"
        formato={brlCompacto}
        linhas={[
          { rotulo: "Receita", valor: x.receita_12m },
          { rotulo: "EBITDA", valor: x.ebitda_12m },
          { rotulo: "Lucro", valor: x.lucro_12m },
        ]}
        nota={[
          "Receita é tudo o que entrou.",
          x.ebitda_12m != null &&
            "EBITDA é o resultado da operação antes de juros, impostos e depreciação.",
          empresa.tipo === "FII"
            ? "O lucro de um fundo pode incluir a reavaliação dos imóveis e passar da receita."
            : "Lucro é o que sobrou no fim.",
        ]
          .filter(Boolean)
          .join(" ")}
      />
      <BlocoBarras
        titulo="Margens"
        formato={pct}
        max={100}
        linhas={[
          { rotulo: "Bruta", valor: x.margem_bruta },
          { rotulo: "EBITDA", valor: x.margem_ebitda },
          { rotulo: "Operacional", valor: x.margem_operacional },
          { rotulo: "Líquida", valor: x.margem_liquida },
        ]}
        nota="Quanto sobra de cada R$ 100 de receita em cada etapa das contas, até o lucro final (margem líquida)."
      />
      {devendo && (
        <BlocoBarras
          titulo="Dívida e caixa"
          formato={brlCompacto}
          linhas={[
            { rotulo: "Dívida bruta", valor: x.divida_bruta },
            { rotulo: "Caixa", valor: x.caixa },
            { rotulo: "Dívida líquida", valor: x.divida_liquida },
          ]}
          nota="Dívida líquida é a dívida menos o caixa. Fica negativa quando há mais dinheiro do que dívida."
        />
      )}
    </div>
  );
}
