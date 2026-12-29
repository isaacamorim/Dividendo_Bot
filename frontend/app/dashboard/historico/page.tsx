"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { HistoricoResponse } from "@/types";
import ScoreChart from "@/components/ScoreChart";
import PriceChart from "@/components/PriceChart";
import Shell from "@/components/Shell";
import AtivoLogo from "@/components/AtivoLogo";
import { SinalBadge } from "@/components/ui/Badge";
import Carregando from "@/components/ui/Carregando";
import { Select, rotuloCls } from "@/components/ui/Input";
import Table, { trCls } from "@/components/ui/Table";

const API = process.env.NEXT_PUBLIC_API_URL || "";
const WATCHLIST = [
  // Bancos
  "BBAS3",
  "ITUB4",
  "BBDC4",

  // Energia
  "TAEE11",
  "ISAE4",
  "CMIG4",
  "CPLE3",
  "EGIE3",

  // Commodities
  "PETR4",
  "VALE3",

  // Telecom
  "VIVT3",

  // Industrial
  "WEGE3",

  // Tecnologia
  "TOTS3",

  // Saúde
  "RADL3",
  "RDOR3",

  // Consumo
  "ABEV3",
  "LREN3",

  // Seguros
  "CXSE3",

  // Papel e Celulose
  "SUZB3",

  // Shopping
  "MULT3",
];

const num = (v: number | null, d = 2) => (v == null ? "—" : v.toFixed(d));
const ddmm = (s: string) => {
  const p = s.split("-");
  return `${p[2]}/${p[1]}`;
};

export default function Historico() {
  const router = useRouter();
  const [ticker, setTicker] = useState("PETR4");
  const [dados, setDados] = useState<HistoricoResponse | null>(null);
  const [carregando, setCarregando] = useState(true);

  const carregar = useCallback(
    async (tk: string) => {
      setCarregando(true);
      try {
        const resp = await fetch(`${API}/scan/historico/${tk}?dias=30`, {
          credentials: "include",
        });
        if (resp.status === 401) {
          router.push("/login");
          return;
        }
        setDados(await resp.json());
      } catch {
        // silencioso
      } finally {
        setCarregando(false);
      }
    },
    [router],
  );

  useEffect(() => {
    carregar(ticker);
  }, [ticker, carregar]);

  return (
    <Shell titulo="Histórico de Score">
      <div>
        <label htmlFor="ativo" className={rotuloCls}>
          Ativo
        </label>
        <div className="flex items-center gap-3">
          <AtivoLogo ticker={ticker} size={36} />
          <Select id="ativo" value={ticker} onChange={(e) => setTicker(e.target.value)}>
            {WATCHLIST.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {carregando ? (
        <Carregando texto="Carregando..." />
      ) : dados ? (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <ScoreChart serie={dados.serie} />
            <PriceChart serie={dados.serie} />
          </div>

          <Table
            colunas={[
              "Data",
              "Score",
              "Sinal",
              "Preço",
              "P.Justo",
              "Upside",
              "DY",
              "ROE",
              "Dív/EBITDA",
              "Payout",
              "Cresc.LPA",
            ]}
          >
            {[...dados.serie].reverse().map((p) => (
              <tr key={p.data} className={trCls}>
                <td className="px-2 xl:px-3 py-2.5">{ddmm(p.data)}</td>
                <td className="px-2 xl:px-3 py-2.5 font-semibold text-zinc-50">
                  {num(p.score, 1)}
                </td>
                <td className="px-2 xl:px-3 py-2.5">
                  <SinalBadge sinal={p.sinal} />
                </td>
                <td className="px-2 xl:px-3 py-2.5">R${num(p.preco)}</td>
                <td className="px-2 xl:px-3 py-2.5">R${num(p.preco_justo)}</td>
                <td
                  className={`px-2 xl:px-3 py-2.5 ${(p.upside ?? 0) >= 0 ? "text-up" : "text-down"}`}
                >
                  {p.upside == null ? "—" : `${p.upside > 0 ? "+" : ""}${p.upside.toFixed(0)}%`}
                </td>
                <td className="px-2 xl:px-3 py-2.5">{num(p.dy, 1)}%</td>
                <td className="px-2 xl:px-3 py-2.5">{num(p.roe, 1)}%</td>
                <td className="px-2 xl:px-3 py-2.5">
                  {p.divida_ebitda == null ? "—" : `${p.divida_ebitda.toFixed(1)}x`}
                </td>
                <td className="px-2 xl:px-3 py-2.5">{num(p.payout, 0)}%</td>
                <td
                  className={`px-2 xl:px-3 py-2.5 ${
                    p.eps_growth == null ? "" : p.eps_growth >= 0 ? "text-up" : "text-down"
                  }`}
                >
                  {p.eps_growth == null
                    ? "—"
                    : `${p.eps_growth > 0 ? "+" : ""}${p.eps_growth.toFixed(0)}%`}
                </td>
              </tr>
            ))}
          </Table>
        </div>
      ) : (
        <div className="text-zinc-400">Sem dados.</div>
      )}
    </Shell>
  );
}
