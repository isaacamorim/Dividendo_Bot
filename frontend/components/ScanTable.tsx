"use client";

import { useState } from "react";
import { AtivoResult, Sinal } from "@/types";
import GptAnaliseModal from "@/components/GptAnaliseModal";
import { BotaoDetalhes, TickerLink } from "@/components/empresa/LinkEmpresa";
import { SinalBadge } from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import Segmented from "@/components/ui/Segmented";
import Table, { thCls, trCls } from "@/components/ui/Table";

type Col = keyof AtivoResult;
type Filtro = "TODOS" | Sinal;

const num = (v: number | null, d = 2) => (v == null ? "—" : v.toFixed(d));
// Células mais justas que o padrão: são 13 colunas e precisam caber em 1280px.
const thJusto = `${thCls} xl:!px-2`;
const truncar = (s: string, n = 14) => (s.length > n ? s.slice(0, n) + "…" : s);

const COLS: { key: Col; label: string; sortable?: boolean }[] = [
  { key: "ticker", label: "Ticker" },
  { key: "setor_perfil", label: "Setor", sortable: false },
  { key: "preco", label: "Preço" },
  { key: "ma200", label: "MA200" },
  { key: "preco_justo", label: "P.Justo" },
  { key: "upside", label: "Upside" },
  { key: "dy", label: "DY" },
  { key: "div_estimado", label: "Div/est" },
  { key: "roe", label: "ROE" },
  { key: "pl", label: "P/L" },
  { key: "score", label: "Score" },
  { key: "sinal", label: "Sinal" },
];

export default function ScanTable({ resultados }: { resultados: AtivoResult[] }) {
  const [filtro, setFiltro] = useState<Filtro>("TODOS");
  const [sortCol, setSortCol] = useState<Col>("score");
  const [asc, setAsc] = useState(false);
  const [gptTicker, setGptTicker] = useState<string | null>(null);

  const upsideFmt = (u: number | null) => (u == null ? "—" : `${u > 0 ? "+" : ""}${u.toFixed(0)}%`);
  const divFmt = (r: AtivoResult) =>
    r.div_estimado == null
      ? "—"
      : r.frequencia === "mensal"
        ? `R$${(r.div_estimado / 12).toFixed(2)}/mês`
        : `R$${r.div_estimado.toFixed(2)}/ano`;

  let dados = filtro === "TODOS" ? resultados : resultados.filter((r) => r.sinal === filtro);
  dados = [...dados].sort((a, b) => {
    const av = a[sortCol];
    const bv = b[sortCol];
    if (typeof av === "number" && typeof bv === "number") return asc ? av - bv : bv - av;
    return asc ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av));
  });

  function sort(c: Col) {
    if (c === sortCol) setAsc(!asc);
    else {
      setSortCol(c);
      setAsc(false);
    }
  }

  return (
    <div>
      <Segmented
        rotulo="Filtrar por sinal"
        valor={filtro}
        onChange={setFiltro}
        opcoes={[
          ["TODOS", "Todos"],
          ["BUY", "Positivo"],
          ["HOLD", "Neutro"],
          ["SELL", "Negativo"],
        ]}
        className="mb-3"
      />

      {/* Tabela — sm+ */}
      <Table
        className="hidden sm:block"
        colunas={
          <>
            {COLS.map((c) => {
              const podeOrdenar = c.sortable !== false;
              return (
                <th
                  key={c.key}
                  onClick={podeOrdenar ? () => sort(c.key) : undefined}
                  className={`${thJusto} ${
                    podeOrdenar ? "cursor-pointer select-none hover:!text-zinc-100" : ""
                  }`}
                >
                  {c.label}
                  {podeOrdenar && sortCol === c.key ? (asc ? " ▲" : " ▼") : ""}
                </th>
              );
            })}
            <th className={thJusto}>Análise</th>
          </>
        }
      >
        {dados.map((r) => (
          <tr key={r.ticker} className={trCls}>
            <td className="px-2 py-2">
              <TickerLink ticker={r.ticker} />
            </td>
            <td className="px-2 py-2 text-zinc-400" title={r.setor_perfil}>
              {truncar(r.setor_perfil)}
            </td>
            <td className="px-2 py-2">R${num(r.preco)}</td>
            <td
              className={`px-2 py-2 ${
                r.ma200 == null ? "" : (r.preco ?? 0) >= r.ma200 ? "text-up" : "text-down"
              }`}
            >
              {r.ma200 == null ? "—" : `R$${r.ma200.toFixed(2)}`}
            </td>
            <td className="px-2 py-2">R${num(r.preco_justo)}</td>
            <td className={`px-2 py-2 ${(r.upside ?? 0) >= 0 ? "text-up" : "text-down"}`}>
              {r.upside == null ? "—" : `${r.upside > 0 ? "+" : ""}${r.upside.toFixed(0)}%`}
            </td>
            <td className="px-2 py-2">{num(r.dy, 1)}%</td>
            <td className="px-2 py-2">
              {r.div_estimado == null
                ? "—"
                : r.frequencia === "mensal"
                  ? `R$${(r.div_estimado / 12).toFixed(2)}/mês`
                  : `R$${r.div_estimado.toFixed(2)}/ano`}
            </td>
            <td className="px-2 py-2">{num(r.roe, 1)}%</td>
            <td className="px-2 py-2">{num(r.pl, 1)}</td>
            <td className="px-2 py-2 font-semibold text-zinc-50">{num(r.score, 1)}</td>
            <td className="px-2 py-2">
              <SinalBadge sinal={r.sinal} />
            </td>
            <td className="px-2 py-2">
              <div className="flex gap-1.5">
                <BotaoDetalhes ticker={r.ticker} />
                <Button icon="spark" onClick={() => setGptTicker(r.ticker)} title="Análise com IA">
                  GPT
                </Button>
              </div>
            </td>
          </tr>
        ))}
      </Table>

      {/* Cards — mobile (<sm) */}
      <div className="space-y-3 sm:hidden">
        {dados.map((r) => (
          <div
            key={r.ticker}
            className="painel rounded-brand border border-line bg-surface-2 p-4 tabular-nums"
          >
            {/* Linha 1: Ticker · Setor · Sinal */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <TickerLink ticker={r.ticker} />
                <span className="truncate text-xs text-zinc-400" title={r.setor_perfil}>
                  {truncar(r.setor_perfil)}
                </span>
              </div>
              <SinalBadge sinal={r.sinal} />
            </div>

            {/* Linha 2: Score · DY · Upside */}
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-zinc-300">
              <span>
                Score: <span className="font-semibold text-zinc-100">{num(r.score, 1)}</span>
              </span>
              <span>DY: {num(r.dy, 1)}%</span>
              <span>
                Upside:{" "}
                <span className={(r.upside ?? 0) >= 0 ? "text-up" : "text-down"}>
                  {upsideFmt(r.upside)}
                </span>
              </span>
            </div>

            {/* Linha 3: Preço · P.Justo · MA200 */}
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-zinc-300">
              <span>Preço: R${num(r.preco)}</span>
              <span>P.Justo: R${num(r.preco_justo)}</span>
              <span>
                MA200:{" "}
                <span
                  className={
                    r.ma200 == null ? "" : (r.preco ?? 0) >= r.ma200 ? "text-up" : "text-down"
                  }
                >
                  {r.ma200 == null ? "—" : `R$${r.ma200.toFixed(2)}`}
                </span>
              </span>
            </div>

            {/* Linha 4: ROE · P/L · Div */}
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-zinc-300">
              <span>ROE: {num(r.roe, 1)}%</span>
              <span>P/L: {num(r.pl, 1)}</span>
              <span>Div: {divFmt(r)}</span>
            </div>

            {/* Linha 5: Detalhes · GPT, 44px */}
            <div className="mt-4 grid grid-cols-2 gap-2">
              <BotaoDetalhes ticker={r.ticker} />
              <Button icon="spark" onClick={() => setGptTicker(r.ticker)}>
                Análise GPT
              </Button>
            </div>
          </div>
        ))}
      </div>

      {gptTicker && <GptAnaliseModal ticker={gptTicker} onClose={() => setGptTicker(null)} />}
    </div>
  );
}
