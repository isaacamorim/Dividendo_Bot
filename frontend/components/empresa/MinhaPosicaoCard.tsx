import { MinhaPosicao } from "@/types/empresa";
import MetricGrid from "@/components/ui/MetricGrid";
import { brl, corVar, num, pctSinal } from "./formato";

export default function MinhaPosicaoCard({ posicao: p }: { posicao: MinhaPosicao }) {
  const ganho = p.atual != null && p.investido != null ? p.atual - p.investido : null;
  return (
    <section>
      <h2 className="eyebrow mb-3">Minha posição</h2>
      <MetricGrid
        colunas="grid-cols-2 sm:grid-cols-4"
        itens={[
          { label: "Quantidade", value: num(p.qtd, 0) },
          { label: "Preço médio", value: brl(p.pm) },
          { label: "Investido", value: brl(p.investido) },
          { label: "Valor atual", value: brl(p.atual) },
          {
            label: "Ganho ou perda",
            value: brl(ganho),
            cor: corVar(ganho),
          },
          {
            label: "Só o preço",
            value: pctSinal(p.rentabilidade_pct),
            cor: corVar(p.rentabilidade_pct),
          },
          { label: "Dividendos", value: brl(p.dividendos) },
          {
            label: "Com dividendos",
            value: pctSinal(p.rent_total_pct),
            cor: corVar(p.rent_total_pct),
          },
        ]}
      />
    </section>
  );
}
