"use client";

import { ClipboardEvent, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import AtivoLogo from "@/components/AtivoLogo";
import { nomeSinal } from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Icon from "@/components/ui/Icon";
import { Input, Select, rotuloCls } from "@/components/ui/Input";

const API = process.env.NEXT_PUBLIC_API_URL || "";
const MAX_LOTE = 20; // mesmo limite do servidor
const CHAVE_LOTE = "watchlist-lote"; // retoma o andamento se a página recarregar

interface Sugestao {
  ticker: string;
  nome: string;
  tipo: string;
  situacao: "ativa" | "inativa" | null;
}

interface Escolhida {
  ticker: string;
  nome?: string;
}

interface ItemLote {
  ticker: string;
  nome: string | null;
  status:
    | "na_fila"
    | "verificando"
    | "adicionada"
    | "reativada"
    | "ja_existia"
    | "nao_encontrada"
    | "erro";
  detalhe: string | null;
  setor_perfil: string | null;
  analise: null | "na_fila" | "analisando" | "pronta" | "sem_dados" | "erro";
  score: number | null;
  sinal: string | null;
}

interface Lote {
  id: string;
  concluido: boolean;
  itens: ItemLote[];
}

const STATUS: Record<ItemLote["status"], { texto: string; cor: string }> = {
  na_fila: { texto: "Na fila", cor: "text-zinc-400" },
  verificando: { texto: "Verificando...", cor: "text-zinc-300" },
  adicionada: { texto: "Adicionada", cor: "text-up" },
  reativada: { texto: "Reativada", cor: "text-up" },
  ja_existia: { texto: "Já estava na lista", cor: "text-wait" },
  nao_encontrada: { texto: "Não encontrada na B3", cor: "text-down" },
  erro: { texto: "Não deu certo", cor: "text-down" },
};

const limpar = (t: string) => t.trim().toUpperCase().replace(/\.SA$/, "");
const ehCodigo = (t: string) => /^[A-Z0-9]{4}\d{1,2}$/.test(t);

/** "PETR4, vale3.SA" → ["PETR4", "VALE3"]; null se houver algo que não é código. */
function lerCodigos(texto: string): string[] | null {
  const partes = texto.split(/[\s,;]+/).map(limpar).filter(Boolean);
  return partes.length > 0 && partes.every(ehCodigo) ? partes : null;
}

function textoAnalise(i: ItemLote): string | null {
  switch (i.analise) {
    case "na_fila":
      return "Análise na fila";
    case "analisando":
      return "Analisando...";
    case "pronta":
      return `Análise pronta${i.sinal ? `: sinal ${nomeSinal(i.sinal).toLowerCase()}` : ""}${
        i.score != null ? `, score ${i.score.toFixed(1)}` : ""
      }`;
    case "sem_dados":
      return "Sem dados para analisar agora";
    case "erro":
      return "A análise falhou. O próximo scan tenta de novo.";
    default:
      return null;
  }
}

export default function AdicionarEmpresas({
  perfis,
  onMudou,
}: {
  perfis: string[];
  onMudou: () => void;
}) {
  const router = useRouter();
  const [leitor, setLeitor] = useState(false);
  const [texto, setTexto] = useState("");
  const [sugestoes, setSugestoes] = useState<Sugestao[]>([]);
  const [buscado, setBuscado] = useState(""); // termo a que as sugestões se referem
  const [escolhidas, setEscolhidas] = useState<Escolhida[]>([]);
  const [setor, setSetor] = useState("");
  const [nota, setNota] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [loteId, setLoteId] = useState<string | null>(null);
  const [lote, setLote] = useState<Lote | null>(null);

  const mudouRef = useRef(onMudou);
  mudouRef.current = onMudou;

  useEffect(() => {
    setLoteId(sessionStorage.getItem(CHAVE_LOTE));
    fetch(`${API}/auth/me`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setLeitor(d?.role === "leitor"))
      .catch(() => {});
  }, []);

  // Sugestões enquanto digita (espera uma pausa e descarta resposta atrasada)
  const termo = texto.trim();
  useEffect(() => {
    if (termo.length < 2) {
      setSugestoes([]);
      setBuscado("");
      return;
    }
    const ctrl = new AbortController();
    const espera = setTimeout(async () => {
      try {
        const r = await fetch(`${API}/watchlist/buscar?q=${encodeURIComponent(termo.slice(0, 80))}`, {
          credentials: "include",
          signal: ctrl.signal,
        });
        if (!r.ok) return;
        setSugestoes((await r.json()).resultados);
        setBuscado(termo);
      } catch {
        // busca cancelada ou sem rede: dá para adicionar pelo código mesmo assim
      }
    }, 250);
    return () => {
      clearTimeout(espera);
      ctrl.abort();
    };
  }, [termo]);

  // Acompanha o lote até terminar
  useEffect(() => {
    if (!loteId) return;
    let vivo = true;
    let espera: ReturnType<typeof setTimeout>;
    let gravadas = 0;
    const encerrar = () => {
      sessionStorage.removeItem(CHAVE_LOTE);
      setLoteId(null);
      mudouRef.current();
    };
    const consultar = async () => {
      try {
        const r = await fetch(`${API}/watchlist/lote/${loteId}`, { credentials: "include" });
        if (!vivo) return;
        if (r.status === 401) {
          router.push("/login");
          return;
        }
        if (r.status === 404 || r.status === 403) {
          setErro("Perdi o andamento (o servidor reiniciou). Confira na lista abaixo o que já entrou.");
          setLote(null);
          encerrar();
          return;
        }
        if (r.ok) {
          const l: Lote = await r.json();
          if (!vivo) return;
          setLote(l);
          if (l.concluido) {
            encerrar();
            return;
          }
          const n = l.itens.filter((i) => i.status === "adicionada" || i.status === "reativada").length;
          if (n > gravadas) {
            gravadas = n;
            mudouRef.current();
          }
        }
      } catch {
        // rede oscilou: tenta de novo no próximo ciclo
      }
      if (vivo) espera = setTimeout(consultar, 1500);
    };
    consultar();
    return () => {
      vivo = false;
      clearTimeout(espera);
    };
  }, [loteId, router]);

  const incluir = useCallback(
    (novas: Escolhida[]) => {
      const juntas = [...escolhidas];
      novas.forEach((n) => {
        if (!juntas.some((e) => e.ticker === n.ticker)) juntas.push(n);
      });
      setErro(
        juntas.length > MAX_LOTE
          ? `São no máximo ${MAX_LOTE} empresas por vez. Ficaram as ${MAX_LOTE} primeiras.`
          : "",
      );
      setEscolhidas(juntas.slice(0, MAX_LOTE));
      setTexto("");
    },
    [escolhidas],
  );

  function confirmarTexto() {
    const codigos = lerCodigos(texto);
    if (codigos) {
      incluir(codigos.map((ticker) => ({ ticker, nome: sugestoes.find((s) => s.ticker === ticker)?.nome })));
      return;
    }
    const primeira = buscado === termo && sugestoes.find((s) => s.situacao !== "ativa");
    if (primeira) incluir([primeira]);
  }

  function colar(e: ClipboardEvent<HTMLInputElement>) {
    const codigos = lerCodigos(e.clipboardData.getData("text"));
    if (codigos && codigos.length > 1) {
      e.preventDefault();
      incluir(codigos.map((ticker) => ({ ticker })));
    }
  }

  async function adicionar() {
    setEnviando(true);
    setErro("");
    try {
      const r = await fetch(`${API}/watchlist/lote`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tickers: escolhidas.map((e) => e.ticker),
          setor_perfil: setor || undefined,
          nota: nota.trim() || undefined,
        }),
      });
      if (r.status === 401) {
        router.push("/login");
        return;
      }
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setErro(typeof d.detail === "string" ? d.detail : "Não consegui adicionar. Tente de novo.");
        return;
      }
      sessionStorage.setItem(CHAVE_LOTE, d.id);
      setLote(d);
      setLoteId(d.id);
      setEscolhidas([]);
      setSetor("");
      setNota("");
    } catch {
      setErro("Sem conexão com o servidor. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  if (leitor) return null; // o servidor também recusa; aqui só não oferece

  const codigoDigitado = lerCodigos(texto);
  const foraDaLista =
    codigoDigitado?.length === 1 &&
    buscado === termo &&
    !sugestoes.some((s) => s.ticker === codigoDigitado[0])
      ? codigoDigitado[0]
      : null;
  const semResultado = termo.length >= 2 && buscado === termo && sugestoes.length === 0 && !codigoDigitado;
  const prontos =
    lote?.itens.filter(
      (i) => !["na_fila", "verificando"].includes(i.status) && !["na_fila", "analisando"].includes(i.analise ?? ""),
    ).length ?? 0;
  const comErro = lote?.concluido ? lote.itens.filter((i) => i.status === "erro") : [];

  return (
    <Card titulo="Adicionar empresas">
      <label htmlFor="busca-empresa" className={rotuloCls}>
        Nome da empresa ou código
      </label>
      <div className="flex gap-2">
        <Input
          id="busca-empresa"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onPaste={colar}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              confirmarTexto();
            }
          }}
          placeholder="Ex.: Itaú ou PETR4, VALE3"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          className="min-w-0 flex-1"
        />
        {codigoDigitado && codigoDigitado.length > 1 && (
          <Button
            onClick={confirmarTexto}
            size="md"
          >
            Escolher {codigoDigitado.length}
          </Button>
        )}
      </div>
      <p className="mt-1 text-xs text-zinc-400">
        Para várias de uma vez, escolha uma a uma ou cole os códigos separados por vírgula (até {MAX_LOTE}).
      </p>

      {(sugestoes.length > 0 || foraDaLista) && termo.length >= 2 && (
        <ul
          aria-label="Sugestões"
          className="mt-2 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface"
        >
          {sugestoes.map((s) => {
            const jaEscolhida = escolhidas.some((e) => e.ticker === s.ticker);
            const bloqueada = s.situacao === "ativa" || jaEscolhida;
            return (
              <li key={s.ticker}>
                <button
                  onClick={() => incluir([s])}
                  disabled={bloqueada}
                  className="flex min-h-[44px] w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-zinc-800 disabled:opacity-50 disabled:hover:bg-transparent"
                >
                  <AtivoLogo ticker={s.ticker} />
                  <span className="w-16 shrink-0 font-medium">{s.ticker}</span>
                  <span className="min-w-0 flex-1 truncate text-zinc-400">{s.nome}</span>
                  <span className="shrink-0 text-xs text-zinc-400">
                    {s.situacao === "ativa"
                      ? "Já na lista"
                      : jaEscolhida
                        ? "Escolhida"
                        : s.situacao === "inativa"
                          ? "Reativar"
                          : s.tipo}
                  </span>
                </button>
              </li>
            );
          })}
          {foraDaLista && (
            <li>
              <button
                onClick={() => incluir([{ ticker: foraDaLista }])}
                className="min-h-[44px] w-full px-3 py-2 text-left text-sm text-zinc-300 hover:bg-zinc-800"
              >
                Usar o código <span className="font-medium">{foraDaLista}</span> (vou conferir se existe)
              </button>
            </li>
          )}
        </ul>
      )}
      {semResultado && (
        <p className="mt-2 text-sm text-zinc-400">
          Nada encontrado com esse nome. Se souber o código, digite-o inteiro (ex.: PETR4).
        </p>
      )}

      {escolhidas.length > 0 && (
        <div className="mt-4 space-y-3 rounded-lg border border-line bg-surface p-3 sm:p-4">
          <ul aria-label="Empresas escolhidas" className="flex flex-wrap gap-2">
            {escolhidas.map((e) => (
              <li key={e.ticker}>
                <button
                  onClick={() => setEscolhidas(escolhidas.filter((x) => x.ticker !== e.ticker))}
                  title={e.nome}
                  aria-label={`Tirar ${e.ticker}`}
                  className="flex min-h-[44px] items-center gap-2 rounded-lg bg-zinc-800 px-3 text-sm hover:bg-zinc-700 sm:min-h-[32px]"
                >
                  {e.ticker} <Icon name="x" size={14} className="text-zinc-400" />
                </button>
              </li>
            ))}
          </ul>
          <details>
            <summary className="flex min-h-[44px] cursor-pointer items-center text-xs text-zinc-400 sm:min-h-0">
              <span aria-hidden className="mr-1">▾</span> Setor e nota (opcional)
            </summary>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="lote-setor" className={rotuloCls}>
                  Setor / Perfil
                </label>
                <Select
                  id="lote-setor"
                  value={setor}
                  onChange={(e) => setSetor(e.target.value)}
                  className="w-full"
                >
                  <option value="">Detectar automaticamente</option>
                  {perfis.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label htmlFor="lote-nota" className={rotuloCls}>
                  Nota
                </label>
                <Input
                  id="lote-nota"
                  value={nota}
                  onChange={(e) => setNota(e.target.value)}
                  placeholder="Ex.: tese de dividendos"
                  className="w-full"
                />
              </div>
            </div>
            {escolhidas.length > 1 && (
              <p className="mt-2 text-xs text-zinc-400">Vale para todas as escolhidas.</p>
            )}
          </details>
          <Button
            onClick={adicionar}
            disabled={enviando || !!loteId}
            variant="primary"
            size="md"
            className="w-full sm:w-auto"
          >
            {enviando
              ? "Enviando..."
              : loteId
                ? "Espere terminar o que está em andamento"
                : `Adicionar ${escolhidas.length} ${escolhidas.length === 1 ? "empresa" : "empresas"}`}
          </Button>
        </div>
      )}

      {erro && (
        <p role="alert" className="mt-3 text-sm text-down">
          {erro}
        </p>
      )}

      {lote && (
        <div className="mt-4 rounded-lg border border-line bg-surface p-3 sm:p-4">
          <p aria-live="polite" className="text-sm text-zinc-300">
            {lote.concluido
              ? "Terminado."
              : `Em andamento: ${prontos} de ${lote.itens.length}. Leva alguns segundos por empresa.`}
          </p>
          <div
            role="progressbar"
            aria-label="Andamento"
            aria-valuenow={prontos}
            aria-valuemin={0}
            aria-valuemax={lote.itens.length}
            className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-800"
          >
            <div
              className="h-full bg-brand-500 transition-[width] duration-300"
              style={{ width: `${(prontos / lote.itens.length) * 100}%` }}
            />
          </div>
          <ul className="mt-2 divide-y divide-line">
            {lote.itens.map((i) => (
              <li key={i.ticker} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-2 text-sm">
                <AtivoLogo ticker={i.ticker} />
                <span className="w-16 shrink-0 font-medium">{i.ticker}</span>
                <span className={STATUS[i.status].cor}>{STATUS[i.status].texto}</span>
                {(i.detalhe || textoAnalise(i)) && (
                  <span className="text-xs text-zinc-400">{i.detalhe || textoAnalise(i)}</span>
                )}
                {i.nome && <span className="w-full truncate text-xs text-zinc-400">{i.nome}</span>}
              </li>
            ))}
          </ul>
          {lote.concluido && (
            <div className="mt-2 flex flex-wrap gap-2">
              {comErro.length > 0 && (
                <Button
                  onClick={() => {
                    incluir(comErro.map((i) => ({ ticker: i.ticker })));
                    setLote(null);
                  }}
                  variant="secondary"
                >
                  Escolher de novo as que falharam
                </Button>
              )}
              <Button
                onClick={() => setLote(null)}
                variant="ghost"
              >
                Fechar
              </Button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
