"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BacktestResult, ComparativoItem, ComparativoResponse } from "@/types";
import BacktestChart from "@/components/BacktestChart";
import Shell from "@/components/Shell";
import AtivoLogo, { Ticker } from "@/components/AtivoLogo";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Carregando from "@/components/ui/Carregando";
import Icon, { IconName } from "@/components/ui/Icon";
import { Select, rotuloCls } from "@/components/ui/Input";
import MetricGrid from "@/components/ui/MetricGrid";
import Segmented from "@/components/ui/Segmented";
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
const PERIODOS = ["1y", "2y", "5y"];

type Modo = "tecnico" | "fundamental";

const pct = (v: number | null | undefined) =>
  v == null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(2)}%`;
const corVal = (v: number | null | undefined) => ((v ?? 0) >= 0 ? "text-up" : "text-down");
const ddmm = (d: string) => {
  const p = d.split("-");
  return `${p[2]}/${p[1]}`;
};

function veredito(it: ComparativoItem): { icone: IconName; cor: string; texto: string } {
  if ((it.n_trades ?? 0) === 0)
    return { icone: "minus", cor: "text-zinc-400", texto: "Sem operações" };
  if ((it.retorno_pct ?? 0) < 0) return { icone: "x", cor: "text-down", texto: "Prejuízo" };
  if ((it.alpha_pct ?? 0) > 0)
    return { icone: "check", cor: "text-up", texto: "Estratégia venceu B&H" };
  return { icone: "chart", cor: "text-zinc-300", texto: "Lucro, mas B&H foi melhor" };
}

function Veredito({ item }: { item: ComparativoItem }) {
  const v = veredito(item);
  return (
    <span className="inline-flex items-center gap-1.5 align-middle">
      <Icon name={v.icone} size={14} className={v.cor} />
      {v.texto}
    </span>
  );
}

export default function Backtest() {
  const router = useRouter();
  const [ticker, setTicker] = useState("PETR4");
  const [periodo, setPeriodo] = useState("5y");
  const [modo, setModo] = useState<Modo>("tecnico");
  const [dados, setDados] = useState<BacktestResult | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [comp, setComp] = useState<ComparativoResponse | null>(null);
  const [rodandoComp, setRodandoComp] = useState(false);

  async function rodarComparativo() {
    setRodandoComp(true);
    try {
      const resp = await fetch(`${API}/backtest/comparativo?periodo=5y`, {
        credentials: "include",
      });
      if (resp.status === 401) {
        router.push("/login");
        return;
      }
      setComp(await resp.json());
    } catch {
      // silencioso
    } finally {
      setRodandoComp(false);
    }
  }

  const carregar = useCallback(
    async (tk: string, per: string, md: Modo) => {
      setCarregando(true);
      const url =
        md === "fundamental"
          ? `${API}/backtest/fundamental/${tk}`
          : `${API}/backtest/${tk}?periodo=${per}`;
      try {
        const resp = await fetch(url, { credentials: "include" });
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
    carregar(ticker, periodo, modo);
  }, [ticker, periodo, modo, carregar]);

  const fund = modo === "fundamental";

  const kpis = dados
    ? fund
      ? [
          { label: "Retorno", value: pct(dados.retorno_pct), cor: corVal(dados.retorno_pct) },
          { label: "CAGR", value: pct(dados.cagr_pct), cor: "text-zinc-100" },
          { label: "Trades", value: `${dados.n_trades ?? 0}`, cor: "text-zinc-100" },
          {
            label: "Win Rate",
            value: dados.win_rate_pct == null ? "—" : `${dados.win_rate_pct}%`,
            cor: "text-zinc-100",
          },
          { label: "Max Drawdown", value: pct(dados.max_drawdown), cor: "text-down" },
        ]
      : [
          { label: "Retorno", value: pct(dados.retorno_pct), cor: corVal(dados.retorno_pct) },
          { label: "CAGR", value: pct(dados.cagr_pct), cor: "text-zinc-100" },
          { label: "Sharpe", value: dados.sharpe?.toFixed(2) ?? "—", cor: "text-zinc-100" },
          { label: "Max Drawdown", value: pct(dados.max_drawdown), cor: "text-down" },
          { label: "Alpha", value: pct(dados.alpha_pct), cor: corVal(dados.alpha_pct) },
          {
            label: "Win Rate",
            value: dados.win_rate_pct == null ? "—" : `${dados.win_rate_pct}%`,
            cor: "text-zinc-100",
          },
        ]
    : [];

  return (
    <Shell titulo="Backtest">
      {/* Toggle de modo */}
      <Segmented
        rotulo="Tipo de backtest"
        valor={modo}
        onChange={setModo}
        opcoes={[
          ["tecnico", "Técnico (MA50/MA200)"],
          ["fundamental", "Fundamental"],
        ]}
      />

      <div className="flex items-end gap-3">
        <AtivoLogo ticker={ticker} size={40} />
        <div>
          <label htmlFor="ativo" className={rotuloCls}>
            Ativo
          </label>
          <Select id="ativo" value={ticker} onChange={(e) => setTicker(e.target.value)}>
            {WATCHLIST.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
        </div>
        {!fund && (
          <div>
            <label htmlFor="periodo" className={rotuloCls}>
              Período
            </label>
            <Select id="periodo" value={periodo} onChange={(e) => setPeriodo(e.target.value)}>
              {PERIODOS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </Select>
          </div>
        )}
      </div>

      {carregando ? (
        <Carregando texto="Rodando backtest..." />
      ) : dados && !dados.erro ? (
        <div className="space-y-6">
          {fund && dados.nota_dados && (
            <div className="rounded-brand border border-wait/30 bg-wait/[0.06] px-4 py-3 text-sm text-wait">
              {dados.nota_dados}
            </div>
          )}

          <div className="flex items-center gap-2 text-xs tabular-nums text-zinc-400">
            <span>{fund ? dados.periodo : (dados.intervalo_datas ?? "")}</span>
            {!fund && <Badge>{dados.origem === "cache" ? "cache" : "ao vivo"}</Badge>}
          </div>

          {/* KPIs */}
          <MetricGrid
            itens={kpis}
            colunas={`grid-cols-2 sm:grid-cols-3 ${fund ? "lg:grid-cols-5" : "lg:grid-cols-6"}`}
          />

          {/* Bloco explicativo */}
          <Card
            titulo="Como interpretar este backtest"
            className="text-sm leading-relaxed text-zinc-300"
          >
            {fund ? (
              <div className="space-y-2">
                <p>
                  A estratégia compra quando o score fundamentalista ≥ 7.0 (empresa com bons
                  fundamentos no preço certo) e vende quando:
                </p>
                <ul className="ml-4 list-disc space-y-1">
                  <li>Score cai abaixo de 5.0 por 3 dias consecutivos</li>
                  <li>ROE cai mais de 30% em relação ao momento da compra</li>
                </ul>
                <p>
                  Esta estratégia testa a tese de dividendos: comprar empresas boas e segurar
                  enquanto os fundamentos sustentam.
                </p>
                <p className="text-wait">
                  <Icon name="alert" size={14} className="mr-1.5 align-[-2px]" />
                  Resultado indicativo: o histórico tem poucos dias ainda. O backtest fica mais
                  confiável com 30+ dias de dados.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <p>
                  A estratégia compra quando MA50 cruza MA200 para cima (tendência de alta
                  confirmada) e vende no stop -8%, take profit +20%, ou quando MA50 cruza MA200 para
                  baixo.
                </p>
                <p>
                  Alpha = retorno da estratégia − Buy &amp; Hold no mesmo período. Alpha negativo
                  significa que teria sido melhor simplesmente comprar e segurar. Para ações de
                  dividendos, isso é comum — o backtest fundamental testa uma abordagem mais
                  adequada.
                </p>
              </div>
            )}
          </Card>

          {/* Gráfico só no técnico */}
          {!fund && <BacktestChart historico={dados.historico} historico_bh={dados.historico_bh} />}

          {/* Trades */}
          <Table
            colunas={["Data", "Tipo", "Preço", "Qtd", "Lucro", fund ? "Motivo saída" : "Motivo"]}
          >
            {(dados.trades ?? []).length === 0 ? (
              <tr>
                <td colSpan={6} className="px-2 xl:px-3 py-6 text-center text-zinc-400">
                  {fund
                    ? "Nenhum sinal de entrada encontrado no período"
                    : "Nenhum cruzamento MA50/MA200 encontrado no período. Experimente um período maior ou tente o modo Fundamental."}
                </td>
              </tr>
            ) : (
              (dados.trades ?? []).map((t, i) => {
                return (
                  <tr key={i} className={trCls}>
                    <td className="px-2 xl:px-3 py-2.5">{ddmm(t.data)}</td>
                    <td className="px-2 xl:px-3 py-2.5 font-medium">{t.tipo}</td>
                    <td className="px-2 xl:px-3 py-2.5">R${t.preco.toFixed(2)}</td>
                    <td className="px-2 xl:px-3 py-2.5">{t.qtd}</td>
                    <td className={`px-2 xl:px-3 py-2.5 ${t.lucro == null ? "" : corVal(t.lucro)}`}>
                      {t.lucro == null ? "—" : `R$${t.lucro.toFixed(2)}`}
                    </td>
                    <td className="px-2 xl:px-3 py-2.5 text-zinc-400">{t.motivo ?? "—"}</td>
                  </tr>
                );
              })
            )}
          </Table>

          <p className="text-xs leading-relaxed text-zinc-400">
            {fund
              ? "Compra quando score ≥ 7.0. Vende quando score < 5.0 por 3 dias consecutivos, ROE cai >30%, ou dívida explode com qualidade caindo. Testa a tese de dividendos, não swing trade."
              : "A estratégia usa cruzamento MA50/MA200. Alpha = retorno ativo − Buy & Hold no mesmo período. Resultados históricos não garantem retornos futuros."}
          </p>
        </div>
      ) : (
        <div className="text-zinc-400">{dados?.erro ?? "Sem dados para este ativo/período."}</div>
      )}

      {/* Análise consolidada — todos os ativos */}
      <section className="border-t border-line pt-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-zinc-50">
            Análise consolidada — todos os ativos
          </h2>
          <Button variant="primary" size="md" onClick={rodarComparativo} disabled={rodandoComp}>
            {rodandoComp ? "Calculando..." : "Rodar análise completa"}
          </Button>
        </div>

        {rodandoComp ? (
          <Card className="animate-pulse text-center text-sm text-zinc-300">
            Calculando backtest para todos os ativos... Isso pode levar 2-3 minutos.
          </Card>
        ) : comp ? (
          <div className="space-y-6">
            <Table
              colunas={[
                "Ticker",
                "Setor",
                "Retorno",
                "CAGR",
                "Alpha",
                "Sharpe",
                "Win Rate",
                "Trades",
                "Veredito",
              ]}
            >
              {comp.ranking.map((it) => (
                <tr key={it.ticker} className={trCls}>
                  <td className="px-2 xl:px-3 py-2.5">
                    <Ticker ticker={it.ticker} />
                  </td>
                  <td className="px-2 xl:px-3 py-2.5 text-zinc-400">{it.setor}</td>
                  <td className={`px-2 xl:px-3 py-2.5 ${corVal(it.retorno_pct)}`}>
                    {pct(it.retorno_pct)}
                  </td>
                  <td className="px-2 xl:px-3 py-2.5">{pct(it.cagr_pct)}</td>
                  <td className={`px-2 xl:px-3 py-2.5 ${corVal(it.alpha_pct)}`}>
                    {pct(it.alpha_pct)}
                  </td>
                  <td className="px-2 xl:px-3 py-2.5">{it.sharpe?.toFixed(2) ?? "—"}</td>
                  <td className="px-2 xl:px-3 py-2.5">
                    {it.win_rate_pct == null ? "—" : `${it.win_rate_pct}%`}
                  </td>
                  <td className="px-2 xl:px-3 py-2.5">{it.n_trades ?? 0}</td>
                  <td className="px-2 xl:px-3 py-2.5 whitespace-nowrap">
                    <Veredito item={it} />
                  </td>
                </tr>
              ))}
            </Table>

            {/* Resumo — 3 números grandes */}
            <MetricGrid
              grande
              colunas="grid-cols-1 sm:grid-cols-3"
              itens={[
                { label: "dos ativos com lucro", value: `${comp.pct_com_lucro ?? "—"}%` },
                { label: "venceram Buy & Hold", value: `${comp.pct_venceu_bh ?? "—"}%` },
                {
                  label: "alpha médio da carteira",
                  value: pct(comp.alpha_medio),
                  cor: corVal(comp.alpha_medio),
                },
              ]}
            />

            <p className="text-xs leading-relaxed text-zinc-400">
              Análise usando estratégia técnica MA50/MA200. Período: 5 anos. Capital inicial:
              R$10.000 por ativo. Resultados históricos não garantem retornos futuros.
            </p>
          </div>
        ) : (
          <Card className="text-center text-sm text-zinc-400">
            Clique em “Rodar análise completa” para comparar a estratégia em todos os ativos (pode
            levar 2-3 minutos).
          </Card>
        )}
      </section>
    </Shell>
  );
}
