import { Empresa, Janela } from "@/types/empresa";
import MetricGrid from "@/components/ui/MetricGrid";
import { corVar, pctSinal } from "./formato";

const JANELAS: [Janela, string][] = [
  ["1m", "1 mês"],
  ["3m", "3 meses"],
  ["6m", "6 meses"],
  ["12m", "12 meses"],
  ["24m", "24 meses"],
];

export default function Rentabilidade({ valores }: { valores: Empresa["rentabilidade"] }) {
  if (!valores || JANELAS.every(([j]) => valores[j] == null)) return null;
  return (
    <section>
      <h3 className="eyebrow mb-3">Rentabilidade com dividendos</h3>
      <MetricGrid
        colunas="grid-cols-2 min-[360px]:grid-cols-3 sm:grid-cols-5"
        itens={JANELAS.map(([j, label]) => ({
          label,
          value: pctSinal(valores[j]),
          cor: corVar(valores[j]),
        }))}
      />
    </section>
  );
}
