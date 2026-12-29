"use client";

import { useEffect, useState } from "react";
import { GptResponse } from "@/types";
import AtivoLogo from "@/components/AtivoLogo";
import Button from "@/components/ui/Button";
import Icon from "@/components/ui/Icon";

const API = process.env.NEXT_PUBLIC_API_URL || "";

const bolinhas = (c: string) => (c === "alta" ? "●●●" : c === "media" ? "●●○" : "●○○");
const rotuloConf = (c: string) => (c === "alta" ? "Alta" : c === "media" ? "Média" : "Baixa");

const ERRO_PADRAO = "Análise indisponível no momento. Tente de novo mais tarde.";
const MENSAGEM_ERRO: Record<string, string> = {
  sem_credito: "💳 Sem crédito na OpenAI. Adicione crédito na conta para voltar a usar a análise.",
  chave_invalida: "🔑 A OpenAI recusou a chave de acesso. Ela precisa ser trocada no servidor.",
  sem_chave: "🔑 A chave da OpenAI não está configurada no servidor.",
  limite: "⏳ Muitas análises em pouco tempo. Aguarde um minuto e tente de novo.",
  timeout: "⏳ A OpenAI demorou demais para responder. Tente de novo.",
  sem_dados: "Este ativo ainda não tem scan salvo. Rode um scan e tente de novo.",
  sessao: "Sua sessão expirou. Entre de novo para usar a análise.",
  sem_permissao: "Seu usuário não tem permissão para usar a análise GPT.",
};

export default function GptAnaliseModal({
  ticker,
  onClose,
}: {
  ticker: string;
  onClose: () => void;
}) {
  const [data, setData] = useState<GptResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const resp = await fetch(`${API}/scan/analisar-gpt/${ticker}`, {
          credentials: "include",
        });
        if (!vivo) return;
        if (resp.status === 401) return setErro("sessao");
        if (resp.status === 403) return setErro("sem_permissao");
        const d: GptResponse = await resp.json();
        if (!vivo) return;
        if (!resp.ok || !d.disponivel || !d.analise) setErro(d.motivo ?? "erro");
        else setData(d);
      } catch {
        if (vivo) setErro("erro");
      } finally {
        if (vivo) setLoading(false);
      }
    })();
    return () => {
      vivo = false;
    };
  }, [ticker]);

  const a = data?.analise;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} aria-hidden />
      <div className="relative max-h-full w-full max-w-lg overflow-y-auto rounded-brand border border-line bg-surface-2 p-5 shadow-pop">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="flex items-center gap-2.5 text-base font-semibold text-zinc-50">
            <AtivoLogo ticker={ticker} size={28} />
            Análise GPT — {ticker}
          </h2>
          <Button variant="ghost" onClick={onClose}>
            Fechar
          </Button>
        </div>

        {loading ? (
          <div className="flex items-center gap-3 py-10 text-sm text-zinc-400">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-zinc-600 border-t-brand-400" />
            Analisando com IA...
          </div>
        ) : erro || !a ? (
          <p className="py-10 text-center text-sm text-zinc-400">
            {MENSAGEM_ERRO[erro ?? ""] ?? ERRO_PADRAO}
          </p>
        ) : (
          <div className="space-y-4 text-sm">
            <section>
              <h3 className="eyebrow mb-1.5">Resumo</h3>
              <p className="text-zinc-300">{a.resumo}</p>
            </section>

            {a.pontos_fortes.length > 0 && (
              <section>
                <h3 className="mb-1.5 flex items-center gap-1.5 font-semibold text-up">
                  <Icon name="check" /> Pontos fortes
                </h3>
                <ul className="list-disc space-y-1 pl-5 text-zinc-300">
                  {a.pontos_fortes.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              </section>
            )}

            {a.riscos.length > 0 && (
              <section>
                <h3 className="mb-1.5 flex items-center gap-1.5 font-semibold text-wait">
                  <Icon name="alert" /> Riscos
                </h3>
                <ul className="list-disc space-y-1 pl-5 text-zinc-300">
                  {a.riscos.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              </section>
            )}

            <section>
              <h3 className="eyebrow mb-1.5">Recomendação</h3>
              <p className="text-zinc-300">{a.recomendacao}</p>
            </section>

            <div className="flex items-center justify-between border-t border-line pt-3 text-xs text-zinc-400">
              <span>
                Confiança:{" "}
                <span className="text-zinc-200">
                  {bolinhas(a.confianca)} {rotuloConf(a.confianca)}
                </span>
              </span>
              <span>Gerado por GPT-4o-mini</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
