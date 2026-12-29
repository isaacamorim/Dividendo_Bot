"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { WatchlistAtivo, WatchlistResponse, WatchlistValidacao } from "@/types";
import Shell from "@/components/Shell";
import { Ticker } from "@/components/AtivoLogo";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Carregando from "@/components/ui/Carregando";
import Icon from "@/components/ui/Icon";
import { Input, Select, rotuloCls } from "@/components/ui/Input";
import Segmented from "@/components/ui/Segmented";
import Table, { trCls } from "@/components/ui/Table";

const API = process.env.NEXT_PUBLIC_API_URL || "";

type Filtro = "TODOS" | "ACOES" | "FIIS" | "INATIVOS";

const dataFmt = (iso: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
};

export default function WatchlistPage() {
  const router = useRouter();
  const [ativos, setAtivos] = useState<WatchlistAtivo[]>([]);
  const [perfis, setPerfis] = useState<string[]>([]);
  const [carregando, setCarregando] = useState(true);

  // Seção adicionar
  const [input, setInput] = useState("");
  const [validando, setValidando] = useState(false);
  const [validacao, setValidacao] = useState<WatchlistValidacao | null>(null);
  const [setorSel, setSetorSel] = useState("");
  const [nota, setNota] = useState("");
  const [adicionando, setAdicionando] = useState(false);
  const [msg, setMsg] = useState<{ tipo: "ok" | "warn" | "erro"; texto: string } | null>(null);

  // Filtro e edição
  const [filtro, setFiltro] = useState<Filtro>("TODOS");
  const [editando, setEditando] = useState<string | null>(null);
  const [editSetor, setEditSetor] = useState("");

  const carregar = useCallback(async () => {
    try {
      const resp = await fetch(`${API}/watchlist`, { credentials: "include" });
      if (resp.status === 401) {
        router.push("/login");
        return;
      }
      const data: WatchlistResponse = await resp.json();
      setAtivos(data.ativos);
      setPerfis(data.perfis || []);
    } catch {
      // silencioso
    } finally {
      setCarregando(false);
    }
  }, [router]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function verificar() {
    const tk = input.trim().toUpperCase().replace(".SA", "");
    if (!tk) return;
    setValidando(true);
    setValidacao(null);
    setMsg(null);
    try {
      const resp = await fetch(`${API}/watchlist/validar/${tk}`, { credentials: "include" });
      const v: WatchlistValidacao = await resp.json();
      setValidacao(v);
      if (v.valido) {
        const detectado = v.setor_perfil || "";
        setSetorSel(detectado);
        if (!v.setor_detectado) {
          setMsg({
            tipo: "warn",
            texto: `⚠️ ${v.ticker} válido, mas sem dados de setor — selecione manualmente.`,
          });
        } else {
          setMsg({
            tipo: "ok",
            texto: `✅ ${v.ticker}${v.nome ? ` — ${v.nome}` : ""} · Setor detectado: ${detectado}`,
          });
        }
      } else {
        setMsg({ tipo: "erro", texto: `❌ Ticker não encontrado na B3` });
      }
    } catch {
      setMsg({ tipo: "erro", texto: "Erro ao validar o ticker." });
    } finally {
      setValidando(false);
    }
  }

  async function adicionar() {
    if (!validacao?.valido) return;
    setAdicionando(true);
    try {
      const resp = await fetch(`${API}/watchlist`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticker: validacao.ticker,
          setor_perfil: setorSel || undefined,
          nota: nota || undefined,
        }),
      });
      if (!resp.ok) {
        const e = await resp.json().catch(() => ({}));
        setMsg({ tipo: "erro", texto: e.detail || "Falha ao adicionar." });
        return;
      }
      setMsg({
        tipo: "ok",
        texto: `✅ ${validacao.ticker} adicionado! Será incluído no próximo scan (amanhã 7h) ou clique em Atualizar agora no dashboard.`,
      });
      setInput("");
      setValidacao(null);
      setNota("");
      setSetorSel("");
      await carregar();
    } catch {
      setMsg({ tipo: "erro", texto: "Erro de rede ao adicionar." });
    } finally {
      setAdicionando(false);
    }
  }

  async function salvarEdicao(ticker: string) {
    try {
      await fetch(`${API}/watchlist/${ticker}`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ setor_perfil: editSetor }),
      });
      setEditando(null);
      await carregar();
    } catch {
      // silencioso
    }
  }

  async function remover(ticker: string) {
    if (!confirm(`Remover ${ticker} da watchlist? (soft delete — o histórico é preservado)`))
      return;
    try {
      await fetch(`${API}/watchlist/${ticker}`, { method: "DELETE", credentials: "include" });
      await carregar();
    } catch {
      // silencioso
    }
  }

  const filtrados = ativos.filter((a) => {
    if (filtro === "INATIVOS") return !a.ativo;
    if (!a.ativo) return false;
    if (filtro === "FIIS") return a.setor_perfil === "FII";
    if (filtro === "ACOES") return a.setor_perfil !== "FII";
    return true;
  });

  const corMsg = msg?.tipo === "ok" ? "text-up" : msg?.tipo === "warn" ? "text-wait" : "text-down";

  return (
    <Shell titulo="Gestão da Watchlist">
      {/* SEÇÃO 1 — Adicionar ativo */}
      <Card titulo="Adicionar ativo">
        <div className="flex gap-2">
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && verificar()}
            placeholder="Código do ativo (ex: PETR4 ou PETR4.SA)"
            className="min-w-0 flex-1"
          />
          <Button size="md" onClick={verificar} disabled={validando || !input.trim()}>
            {validando ? "Verificando..." : "Verificar"}
          </Button>
        </div>

        {msg && <p className={`mt-3 text-sm ${corMsg}`}>{msg.texto}</p>}

        {validacao?.valido && (
          <div className="mt-4 space-y-4 border-t border-line pt-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={rotuloCls}>Setor / Perfil</label>
                <Select
                  value={setorSel}
                  onChange={(e) => setSetorSel(e.target.value)}
                  className="w-full"
                >
                  {setorSel && !perfis.includes(setorSel) && (
                    <option value={setorSel}>{setorSel}</option>
                  )}
                  {perfis.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className={rotuloCls}>Nota (opcional)</label>
                <Input
                  value={nota}
                  onChange={(e) => setNota(e.target.value)}
                  placeholder="Ex: tese de dividendos"
                  className="w-full"
                />
              </div>
            </div>
            <Button variant="primary" size="md" onClick={adicionar} disabled={adicionando}>
              {adicionando ? "Adicionando..." : "Adicionar à watchlist"}
            </Button>
          </div>
        )}
      </Card>

      {/* SEÇÃO 2 — Ativos monitorados */}
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="eyebrow">Ativos monitorados</h2>
          <Segmented
            rotulo="Filtrar ativos"
            valor={filtro}
            onChange={setFiltro}
            opcoes={[
              ["TODOS", "Todos"],
              ["ACOES", "Ações"],
              ["FIIS", "FIIs"],
              ["INATIVOS", "Inativos"],
            ]}
          />
        </div>

        {carregando ? (
          <Carregando texto="Carregando..." />
        ) : (
          <Table colunas={["Ticker", "Nome", "Setor/Perfil", "Adicionado", "Nota", "Ações"]}>
            {filtrados.map((a) => (
              <tr key={a.ticker} className={`${trCls} ${a.ativo ? "" : "opacity-50"}`}>
                <td className="px-2 xl:px-3 py-2">
                  <Ticker ticker={a.ticker} />
                </td>
                <td className="px-2 xl:px-3 py-2 text-zinc-400">{a.nome || "—"}</td>
                <td className="px-2 xl:px-3 py-2">
                  {editando === a.ticker ? (
                    <Select value={editSetor} onChange={(e) => setEditSetor(e.target.value)}>
                      {editSetor && !perfis.includes(editSetor) && (
                        <option value={editSetor}>{editSetor}</option>
                      )}
                      {perfis.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    a.setor_perfil || "—"
                  )}
                </td>
                <td className="px-2 xl:px-3 py-2 text-zinc-400">{dataFmt(a.adicionado_em)}</td>
                <td className="px-2 xl:px-3 py-2 text-zinc-400" title={a.nota || ""}>
                  {a.nota ? (a.nota.length > 20 ? a.nota.slice(0, 20) + "…" : a.nota) : "—"}
                </td>
                <td className="px-2 xl:px-3 py-2">
                  {editando === a.ticker ? (
                    <div className="flex gap-1">
                      <Button variant="primary" onClick={() => salvarEdicao(a.ticker)}>
                        Salvar
                      </Button>
                      <Button variant="ghost" onClick={() => setEditando(null)}>
                        Cancelar
                      </Button>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <Button
                        variant="ghost"
                        onClick={() => {
                          setEditando(a.ticker);
                          setEditSetor(a.setor_perfil || "");
                        }}
                        title="Editar setor/perfil"
                        aria-label={`Editar ${a.ticker}`}
                      >
                        <Icon name="pencil" />
                      </Button>
                      {a.ativo && (
                        <Button
                          variant="danger"
                          onClick={() => remover(a.ticker)}
                          title="Remover"
                          aria-label={`Remover ${a.ticker}`}
                        >
                          <Icon name="trash" />
                        </Button>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            ))}
            {filtrados.length === 0 && (
              <tr>
                <td colSpan={6} className="px-2 xl:px-3 py-8 text-center text-zinc-400">
                  Nenhum ativo neste filtro.
                </td>
              </tr>
            )}
          </Table>
        )}
      </section>
    </Shell>
  );
}
