"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CarteiraResumo } from "@/types";
import CarteiraPie from "@/components/CarteiraPie";
import Shell from "@/components/Shell";
import { TickerLink } from "@/components/empresa/LinkEmpresa";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Carregando from "@/components/ui/Carregando";
import { Input } from "@/components/ui/Input";
import MetricGrid from "@/components/ui/MetricGrid";
import Table, { trCls } from "@/components/ui/Table";

const API = process.env.NEXT_PUBLIC_API_URL || "";
const brl = (v: number) => `R$${v.toFixed(2)}`;
const hoje = () => new Date().toISOString().slice(0, 10);
const corVal = (v: number) => (v >= 0 ? "text-up" : "text-down");

export default function Carteira() {
  const router = useRouter();
  const [dados, setDados] = useState<CarteiraResumo | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [msg, setMsg] = useState("");

  // formulário posição
  const [pTicker, setPTicker] = useState("");
  const [pPreco, setPPreco] = useState("");
  const [pQtd, setPQtd] = useState("");
  const [pData, setPData] = useState(hoje());
  const [pNota, setPNota] = useState("");

  // formulário dividendo
  const [dTicker, setDTicker] = useState("");
  const [dValor, setDValor] = useState("");
  const [dData, setDData] = useState(hoje());

  const carregar = useCallback(async () => {
    try {
      const resp = await fetch(`${API}/carteira`, { credentials: "include" });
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
  }, [router]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function addPosicao() {
    setMsg("");
    const resp = await fetch(`${API}/carteira/posicao`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ticker: pTicker,
        preco_compra: parseFloat(pPreco),
        quantidade: parseInt(pQtd, 10),
        data_compra: pData,
        nota: pNota || null,
      }),
    });
    if (resp.ok) {
      setPTicker("");
      setPPreco("");
      setPQtd("");
      setPNota("");
      await carregar();
      setMsg("Posição adicionada.");
    } else {
      setMsg("Erro ao adicionar posição.");
    }
  }

  async function addDividendo() {
    setMsg("");
    const resp = await fetch(`${API}/carteira/dividendo`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ticker: dTicker,
        valor_por_acao: parseFloat(dValor),
        data_pagamento: dData,
      }),
    });
    if (resp.ok) {
      setDTicker("");
      setDValor("");
      await carregar();
      setMsg("Dividendo registrado.");
    } else {
      setMsg("Erro ao registrar dividendo.");
    }
  }

  const cards = dados
    ? [
        { label: "Total investido", value: brl(dados.total_investido), cor: "text-zinc-100" },
        { label: "Valor atual", value: brl(dados.total_atual), cor: "text-zinc-100" },
        {
          label: "Lucro de capital",
          value: brl(dados.lucro_capital),
          cor: corVal(dados.lucro_capital),
        },
        { label: "Dividendos", value: brl(dados.total_dividendos), cor: "text-up" },
        {
          label: "Retorno total",
          value: `${dados.rent_total_pct >= 0 ? "+" : ""}${dados.rent_total_pct}%`,
          cor: corVal(dados.rent_total_pct),
        },
      ]
    : [];

  return (
    <Shell titulo="Minha Carteira">
      {carregando ? (
        <Carregando texto="Carregando carteira..." />
      ) : dados ? (
        <div className="space-y-6">
          {/* Cards de resumo */}
          <MetricGrid itens={cards} colunas="grid-cols-2 sm:grid-cols-3 lg:grid-cols-5" />

          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
            {/* Posições */}
            <div className="min-w-0">
              {!dados.posicoes.length && (
                <Card className="mb-3 text-sm text-zinc-300">
                  Sua carteira está vazia. Adicione a primeira posição no formulário abaixo. Só você
                  vê o que registrar aqui.
                </Card>
              )}
              {/* Tabela — sm+ */}
              <Table
                className="hidden sm:block"
                colunas={[
                  "Ticker",
                  "Qtd",
                  "PM",
                  "Atual",
                  "Investido",
                  "V.Atual",
                  "Rent.%",
                  "Div",
                  "Ret.Tot%",
                ]}
              >
                {dados.posicoes.map((p) => (
                  <tr key={p.ticker} className={trCls}>
                    <td className="px-2 xl:px-3 py-2">
                      <TickerLink ticker={p.ticker} />
                    </td>
                    <td className="px-2 xl:px-3 py-2">{p.qtd}</td>
                    <td className="px-2 xl:px-3 py-2">{brl(p.pm)}</td>
                    <td className="px-2 xl:px-3 py-2">{brl(p.preco_atual)}</td>
                    <td className="px-2 xl:px-3 py-2">{brl(p.investido)}</td>
                    <td className="px-2 xl:px-3 py-2">{brl(p.atual)}</td>
                    <td
                      className={`px-2 xl:px-3 py-2 font-semibold ${corVal(p.rentabilidade_pct)}`}
                    >
                      {p.rentabilidade_pct >= 0 ? "+" : ""}
                      {p.rentabilidade_pct}%
                    </td>
                    <td className="px-2 xl:px-3 py-2">{brl(p.dividendos)}</td>
                    <td className={`px-2 xl:px-3 py-2 font-semibold ${corVal(p.rent_total_pct)}`}>
                      {p.rent_total_pct >= 0 ? "+" : ""}
                      {p.rent_total_pct}%
                    </td>
                  </tr>
                ))}
              </Table>

              {/* Cards — mobile (<sm) */}
              <div className="space-y-3 sm:hidden">
                {dados.posicoes.map((p) => (
                  <div
                    key={p.ticker}
                    className="painel rounded-brand border border-line bg-surface-2 p-4 tabular-nums"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <TickerLink ticker={p.ticker} />
                      <span className={`text-sm font-semibold ${corVal(p.rent_total_pct)}`}>
                        Ret. {p.rent_total_pct >= 0 ? "+" : ""}
                        {p.rent_total_pct}%
                      </span>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-zinc-300">
                      <span>Qtd: {p.qtd}</span>
                      <span>PM: {brl(p.pm)}</span>
                      <span>Atual: {brl(p.preco_atual)}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-zinc-300">
                      <span>Investido: {brl(p.investido)}</span>
                      <span>V.Atual: {brl(p.atual)}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-zinc-300">
                      <span>
                        Rent.:{" "}
                        <span className={`font-semibold ${corVal(p.rentabilidade_pct)}`}>
                          {p.rentabilidade_pct >= 0 ? "+" : ""}
                          {p.rentabilidade_pct}%
                        </span>
                      </span>
                      <span>Div: {brl(p.dividendos)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Pizza */}
            {dados.posicoes.length > 0 && <CarteiraPie posicoes={dados.posicoes} />}
          </div>

          {msg && (
            <p className="rounded-md border border-line bg-surface-2 px-3 py-2.5 text-sm text-zinc-100">
              {msg}
            </p>
          )}

          {/* Formulários */}
          <div className="grid gap-6 md:grid-cols-2">
            <Card titulo="Adicionar posição">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  className="w-full"
                  placeholder="Ticker"
                  value={pTicker}
                  onChange={(e) => setPTicker(e.target.value)}
                />
                <Input
                  className="w-full"
                  placeholder="Preço"
                  type="number"
                  value={pPreco}
                  onChange={(e) => setPPreco(e.target.value)}
                />
                <Input
                  className="w-full"
                  placeholder="Quantidade"
                  type="number"
                  value={pQtd}
                  onChange={(e) => setPQtd(e.target.value)}
                />
                <Input
                  className="w-full"
                  type="date"
                  value={pData}
                  onChange={(e) => setPData(e.target.value)}
                />
                <Input
                  className="w-full sm:col-span-2"
                  placeholder="Nota (opcional)"
                  value={pNota}
                  onChange={(e) => setPNota(e.target.value)}
                />
              </div>
              <Button
                variant="primary"
                size="md"
                onClick={addPosicao}
                disabled={!pTicker || !pPreco || !pQtd}
                className="mt-4 w-full"
              >
                Adicionar
              </Button>
            </Card>

            <Card titulo="Registrar dividendo">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  className="w-full"
                  placeholder="Ticker"
                  value={dTicker}
                  onChange={(e) => setDTicker(e.target.value)}
                />
                <Input
                  className="w-full"
                  placeholder="Valor/ação"
                  type="number"
                  value={dValor}
                  onChange={(e) => setDValor(e.target.value)}
                />
                <Input
                  className="w-full sm:col-span-2"
                  type="date"
                  value={dData}
                  onChange={(e) => setDData(e.target.value)}
                />
              </div>
              <Button
                variant="primary"
                size="md"
                onClick={addDividendo}
                disabled={!dTicker || !dValor}
                className="mt-4 w-full"
              >
                Registrar
              </Button>
            </Card>
          </div>
        </div>
      ) : (
        <div className="text-zinc-400">Sem dados.</div>
      )}
    </Shell>
  );
}
