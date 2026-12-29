import { useState } from "react";
import { ProventoNaoRegistrado } from "@/types/proventos";
import { Ticker } from "@/components/AtivoLogo";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { dataBr, inteiro, reais, reaisPorAcao } from "./formato";

const POR_VEZ = 10;

export default function NaoRegistrados({
  itens,
  onRegistrar,
}: {
  itens: ProventoNaoRegistrado[];
  onRegistrar: (p: ProventoNaoRegistrado) => void;
}) {
  const [visiveis, setVisiveis] = useState(POR_VEZ);
  if (!itens.length) {
    return (
      <Card className="text-sm text-zinc-300">
        Nada pendente entre os proventos que o Yahoo informa para a sua carteira.
      </Card>
    );
  }
  return (
    <>
      <ul className="painel divide-y divide-line rounded-brand border border-line bg-surface-2">
        {itens.slice(0, visiveis).map((p) => (
          <li
            key={`${p.ticker}-${p.data_ex}`}
            className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"
          >
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <Ticker ticker={p.ticker} />
                {p.recente && <Badge tom="wait">Pode ainda não ter sido pago</Badge>}
              </div>
              <p className="text-[13px] tabular-nums text-zinc-400">
                Data-com {dataBr(p.data_com)} · {reaisPorAcao(p.valor_por_acao)} por ação ×{" "}
                {inteiro(p.quantidade)}
              </p>
              {p.registro_parecido && (
                <p className="text-[13px] text-wait">
                  Você já registrou {reaisPorAcao(p.registro_parecido.valor_por_acao)} por ação em{" "}
                  {dataBr(p.registro_parecido.data_pagamento)}. Confira se não é este.
                </p>
              )}
            </div>
            <div className="flex items-center justify-between gap-4 sm:justify-end">
              <span className="tabular-nums">
                <span className="block text-xs text-zinc-400">Valor bruto estimado</span>
                <span className="font-semibold text-zinc-50">{reais(p.total_estimado)}</span>
              </span>
              <Button
                onClick={() => onRegistrar(p)}
                aria-label={`Registrar provento de ${p.ticker} com data-com ${dataBr(p.data_com)}`}
              >
                Registrar
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {itens.length > visiveis && (
        <Button className="mt-3 w-full" onClick={() => setVisiveis((v) => v + 20)}>
          Mostrar mais ({itens.length - visiveis})
        </Button>
      )}
    </>
  );
}
