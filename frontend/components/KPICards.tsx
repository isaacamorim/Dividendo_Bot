import MetricGrid from "@/components/ui/MetricGrid";

interface Props {
  buy: number;
  hold: number;
  sell: number;
  ultima_atualizacao: string;
}

export default function KPICards({ buy, hold, sell, ultima_atualizacao }: Props) {
  return (
    <MetricGrid
      grande
      colunas="grid-cols-2 sm:grid-cols-4"
      itens={[
        { label: "Positivo", value: buy, cor: "text-up" },
        { label: "Neutro", value: hold, cor: "text-wait" },
        { label: "Negativo", value: sell, cor: "text-down" },
        {
          label: "Atualizado",
          value: <span className="text-lg tracking-normal">{ultima_atualizacao}</span>,
        },
      ]}
    />
  );
}
