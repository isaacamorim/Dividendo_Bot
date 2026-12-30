"use client";

import { useCallback, useEffect, useState } from "react";
import { Alerta, AlertasResponse } from "@/types";
import { Ticker } from "@/components/AtivoLogo";
import Badge, { nomeSinal, Tom } from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import Icon from "@/components/ui/Icon";

const API = process.env.NEXT_PUBLIC_API_URL || "";
const POLL_MS = 5 * 60 * 1000; // 5 minutos

const tomTipo = (tipo: string): Tom => {
  if (tipo === "NOVO_BUY" || tipo === "TAKE_PROFIT") return "up";
  if (tipo === "SAIU_BUY") return "wait";
  if (tipo === "STOP_LOSS") return "down";
  return "neutral";
};

const rotuloTipo = (tipo: string) =>
  ({
    NOVO_BUY: "SINAL POSITIVO",
    SAIU_BUY: "DEIXOU DE SER POSITIVO",
    STOP_LOSS: "STOP LOSS",
    TAKE_PROFIT: "TAKE PROFIT",
  })[tipo] ?? tipo;

// O texto do alerta vem pronto da API (e do banco, nos antigos) com os códigos em inglês.
const traduzir = (mensagem: string) =>
  mensagem
    .replace("entrou em BUY", "entrou em sinal positivo")
    .replace("saiu de BUY", "saiu do sinal positivo")
    .replace(/\b(BUY|HOLD|SELL)\b/g, (s) => nomeSinal(s).toLowerCase());

const horario = (iso: string) => {
  const d = new Date(iso);
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
};

export default function AlertaBadge() {
  const [alertas, setAlertas] = useState<Alerta[]>([]);
  const [naoLidos, setNaoLidos] = useState(0);
  const [aberto, setAberto] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const resp = await fetch(`${API}/alertas`, { credentials: "include" });
      if (!resp.ok) return;
      const data: AlertasResponse = await resp.json();
      setAlertas(data.alertas);
      setNaoLidos(data.total_nao_lidos);
    } catch {
      // silencioso — mantém estado anterior
    }
  }, []);

  useEffect(() => {
    carregar();
    const id = setInterval(carregar, POLL_MS);
    return () => clearInterval(id);
  }, [carregar]);

  // Título da aba reflete os não lidos.
  useEffect(() => {
    document.title = naoLidos > 0 ? `(${naoLidos}) Dividend Bot` : "Dividend Bot";
  }, [naoLidos]);

  async function marcarTodos() {
    try {
      await fetch(`${API}/alertas/marcar-todos-lidos`, {
        method: "POST",
        credentials: "include",
      });
      await carregar();
    } catch {
      // silencioso
    }
  }

  async function marcarUm(id: number) {
    try {
      await fetch(`${API}/alertas/${id}/lido`, { method: "POST", credentials: "include" });
      await carregar();
    } catch {
      // silencioso
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        className="relative flex h-11 w-11 items-center justify-center rounded-md text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-zinc-50 lg:h-9 lg:w-9"
        aria-label="Alertas"
      >
        <Icon name="bell" size={20} />
        {naoLidos > 0 && (
          <span className="absolute right-0 top-0 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold tabular-nums text-white">
            {naoLidos > 99 ? "99+" : naoLidos}
          </span>
        )}
      </button>

      {aberto && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="absolute inset-0 bg-black/60"
            onClick={() => setAberto(false)}
            aria-hidden
          />
          <aside className="relative flex h-full w-full max-w-md flex-col border-l border-line bg-surface-2 shadow-pop">
            <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
              <h2 className="whitespace-nowrap text-sm font-semibold text-zinc-50">
                Alertas {naoLidos > 0 && <span className="text-down">({naoLidos})</span>}
              </h2>
              <div className="flex gap-2">
                {naoLidos > 0 && <Button onClick={marcarTodos}>Marcar todos como lidos</Button>}
                <Button variant="ghost" onClick={() => setAberto(false)}>
                  Fechar
                </Button>
              </div>
            </header>

            <div className="flex-1 overflow-y-auto">
              {alertas.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-zinc-400">Nenhum alerta ainda.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {alertas.map((a) => (
                    <li
                      key={a.id}
                      onClick={() => !a.lido && marcarUm(a.id)}
                      className={`cursor-pointer px-4 py-3 transition-colors hover:bg-zinc-800/60 ${
                        a.lido ? "opacity-50" : ""
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <Ticker ticker={a.ticker} />
                        <Badge tom={tomTipo(a.tipo)}>{rotuloTipo(a.tipo)}</Badge>
                        <span className="ml-auto whitespace-nowrap text-xs tabular-nums text-zinc-400">
                          {horario(a.created_at)}
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm text-zinc-300">{traduzir(a.mensagem)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
