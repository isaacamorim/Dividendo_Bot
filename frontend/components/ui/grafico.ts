// Aparência comum dos gráficos Recharts.
export const COR = {
  principal: "rgb(var(--blue-500))",
  referencia: "rgb(var(--navy-300))",
};

export const GRADE = { stroke: "rgb(var(--navy-700))", vertical: false };

export const EIXO = {
  stroke: "rgb(var(--navy-400))",
  fontSize: 11,
  tickLine: false,
  axisLine: { stroke: "rgb(var(--navy-700))" },
};

export const TOOLTIP = {
  contentStyle: {
    background: "rgb(var(--navy-800))",
    border: "1px solid rgb(var(--navy-600))",
    borderRadius: 8,
    fontSize: 12,
  },
  labelStyle: { color: "rgb(var(--navy-300))" },
  itemStyle: { color: "rgb(var(--navy-50))" },
};

// Composição da carteira: ordem validada para daltonismo sobre o painel escuro.
export const CATEGORIAS = [
  "#338ced",
  "#e76624",
  "#00a888",
  "#d28e05",
  "#e24d8b",
  "#0aac23",
  "#9887ef",
  "#eb6263",
];
