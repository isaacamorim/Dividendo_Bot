"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { ProventoNaoRegistrado } from "@/types/proventos";
import AtivoLogo from "@/components/AtivoLogo";
import Button from "@/components/ui/Button";
import { Input, rotuloCls } from "@/components/ui/Input";
import { dataBr, hojeIso, inteiro, lerNumero, reais } from "./formato";

const API = process.env.NEXT_PUBLIC_API_URL || "";

/** Confirmação de um recebimento. Nada é gravado sem a data de pagamento e o clique final. */
export default function RegistrarProventoModal({
  provento: p,
  onFechar,
  onRegistrado,
}: {
  provento: ProventoNaoRegistrado;
  onFechar: () => void;
  onRegistrado: () => void;
}) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState("");
  const [valor, setValor] = useState(String(p.valor_por_acao).replace(".", ","));
  const [qtd, setQtd] = useState(String(p.quantidade));
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");

  // <dialog> nativo: prende o foco, fecha no Esc e devolve o foco ao botão.
  useEffect(() => {
    if (!dialogo.current?.open) dialogo.current?.showModal();
  }, []);

  const v = lerNumero(valor);
  const valorOk = Number.isFinite(v) && v > 0;
  const dataOk = data >= p.data_ex && data <= hojeIso();
  const q = /^\d{1,9}$/.test(qtd.trim()) ? Number(qtd) : 0;
  const pronto = valorOk && dataOk && q > 0;

  async function confirmar(e: FormEvent) {
    e.preventDefault();
    if (!pronto || enviando) return;
    setErro("");
    setEnviando(true);
    try {
      const resp = await fetch(`${API}/carteira/dividendo`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticker: p.ticker,
          valor_por_acao: v,
          data_pagamento: data,
          quantidade: q,
        }),
      });
      if (resp.ok) return onRegistrado();
      setErro(
        resp.status === 401
          ? "Sua sessão expirou. Entre de novo para registrar."
          : "Não foi possível registrar. Tente de novo.",
      );
    } catch {
      setErro("Sem conexão com o servidor. Confira a lista antes de tentar de novo.");
    }
    setEnviando(false);
  }

  return (
    <dialog
      ref={dialogo}
      onClose={onFechar}
      aria-labelledby="titulo-registrar"
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-brand border border-line bg-surface-2 p-5 text-zinc-100 shadow-pop backdrop:bg-black/60"
    >
      <form onSubmit={confirmar} className="space-y-4">
        <h2
          id="titulo-registrar"
          className="flex items-center gap-2.5 text-base font-semibold text-zinc-50"
        >
          <AtivoLogo ticker={p.ticker} size={28} />
          Registrar provento de {p.ticker}
        </h2>
        <p className="text-sm text-zinc-300">
          Data-com {dataBr(p.data_com)}. Confira no extrato da corretora o dia e o valor que caíram
          na conta.
        </p>

        <label className="block">
          <span className={rotuloCls}>Data do pagamento</span>
          <Input
            className="w-full"
            type="date"
            required
            min={p.data_ex}
            max={hojeIso()}
            value={data}
            onChange={(e) => setData(e.target.value)}
          />
          {data && !dataOk && (
            <span className="mt-1.5 block text-xs text-down">
              A data precisa ficar entre {dataBr(p.data_ex)} e hoje.
            </span>
          )}
        </label>

        <label className="block">
          <span className={rotuloCls}>Valor recebido por ação (R$)</span>
          <Input
            className="w-full"
            inputMode="decimal"
            required
            value={valor}
            onChange={(e) => setValor(e.target.value)}
          />
          <span className="mt-1.5 block text-xs text-zinc-400">
            Este é o valor antes do imposto. Se foi JCP, informe o que você recebeu de fato.
          </span>
        </label>

        <label className="block">
          <span className={rotuloCls}>Quantidade na data-com</span>
          <Input
            className="w-full"
            inputMode="numeric"
            required
            value={qtd}
            onChange={(e) => setQtd(e.target.value)}
          />
          {p.quantidade !== p.quantidade_atual && (
            <span className="mt-1.5 block text-xs text-zinc-400">
              Hoje você tem {inteiro(p.quantidade_atual)}, mas só o que já tinha na data-com dá
              direito a este provento.
            </span>
          )}
        </label>

        <div className="flex items-baseline justify-between border-t border-line pt-4 tabular-nums">
          <span className="text-sm text-zinc-400">Total a registrar</span>
          <span className="text-lg font-semibold text-zinc-50">
            {reais(valorOk && q > 0 ? v * q : null)}
          </span>
        </div>

        {erro && (
          <p role="alert" className="text-sm text-down">
            {erro}
          </p>
        )}

        <div className="flex gap-3">
          <Button size="md" className="flex-1" onClick={() => dialogo.current?.close()}>
            Cancelar
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="md"
            className="flex-1"
            disabled={!pronto || enviando}
          >
            {enviando ? "Registrando..." : "Confirmar"}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
