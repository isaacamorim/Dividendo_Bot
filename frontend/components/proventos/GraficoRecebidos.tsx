"use client";

import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ProventosCarteira } from "@/types/proventos";
import Card from "@/components/ui/Card";
import Segmented from "@/components/ui/Segmented";
import { COR, EIXO, GRADE, TOOLTIP } from "@/components/ui/grafico";
import { inteiro, reais } from "./formato";

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

type Barra = { rotulo: string; total: number };

function Barras({ dados, resumo }: { dados: Barra[]; resumo: string }) {
  if (!dados.some((d) => d.total > 0)) {
    return (
      <div className="flex h-60 items-center justify-center text-center text-sm text-zinc-400">
        Nada recebido neste período.
      </div>
    );
  }
  return (
    <div role="img" aria-label={resumo}>
      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={dados} margin={{ top: 8, right: 0, bottom: 0, left: 0 }}>
          <CartesianGrid {...GRADE} />
          <XAxis dataKey="rotulo" {...EIXO} minTickGap={12} />
          <YAxis {...EIXO} width={48} tickFormatter={(v) => inteiro(Number(v))} />
          <Tooltip
            {...TOOLTIP}
            cursor={{ fill: "rgb(var(--navy-800))" }}
            formatter={(v) => [reais(Number(v)), "Recebido"]}
          />
          <Bar dataKey="total" fill={COR.principal} radius={[3, 3, 0, 0]} maxBarSize={36} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Meses seguidos até o atual, com zero onde nada foi recebido. */
function ultimosMeses(porMes: ProventosCarteira["por_mes"], quantos: number): Barra[] {
  const totais = new Map(porMes.map((m) => [m.mes, m.total]));
  const agora = new Date();
  return Array.from({ length: quantos }, (_, i) => {
    const d = new Date(agora.getFullYear(), agora.getMonth() - quantos + 1 + i, 1);
    const chave = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    return {
      rotulo: `${MESES[d.getMonth()]}/${String(d.getFullYear()).slice(2)}`,
      total: totais.get(chave) ?? 0,
    };
  });
}

export function RecebidosPorMes({ porMes }: { porMes: ProventosCarteira["por_mes"] }) {
  const [janela, setJanela] = useState<"12" | "24">("12");
  const dados = ultimosMeses(porMes, Number(janela));
  const soma = dados.reduce((s, d) => s + d.total, 0);
  return (
    <Card className="min-w-0">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="eyebrow">Recebido por mês (R$)</h3>
        <Segmented
          rotulo="Período do gráfico"
          valor={janela}
          onChange={setJanela}
          opcoes={[
            ["12", "12 meses"],
            ["24", "24 meses"],
          ]}
        />
      </div>
      <Barras dados={dados} resumo={`Total de ${reais(soma)} nos últimos ${janela} meses`} />
    </Card>
  );
}

export function RecebidosPorAno({ porAno }: { porAno: ProventosCarteira["por_ano"] }) {
  const atual = new Date().getFullYear();
  const totais = new Map(porAno.map((a) => [a.ano, a.total]));
  const primeiro = Math.max(Math.min(atual, ...porAno.map((a) => a.ano)), atual - 9);
  const dados = Array.from({ length: atual - primeiro + 1 }, (_, i) => ({
    rotulo: `${primeiro + i}${primeiro + i === atual ? "*" : ""}`,
    total: totais.get(primeiro + i) ?? 0,
  }));
  return (
    <Card className="flex min-w-0 flex-col" titulo="Recebido por ano (R$)">
      <Barras
        dados={dados}
        resumo={dados.map((d) => `${d.rotulo}: ${reais(d.total)}`).join("; ")}
      />
      <p className="mt-3 text-xs text-zinc-400">* {atual} ainda em andamento.</p>
    </Card>
  );
}
