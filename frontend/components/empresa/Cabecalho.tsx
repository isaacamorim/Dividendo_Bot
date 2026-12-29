import { ReactNode } from "react";
import { Empresa } from "@/types/empresa";
import AtivoLogo from "@/components/AtivoLogo";
import Badge, { SinalBadge } from "@/components/ui/Badge";
import Card from "@/components/ui/Card";
import { brl, corVar, dataHora, diaMesAno, num, pct, pctSinal } from "./formato";

const TIPO = { ACAO: "Ação", FII: "Fundo imobiliário" };

function Destaque({
  rotulo,
  nota,
  children,
}: {
  rotulo: string;
  nota: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="eyebrow">{rotulo}</dt>
      <dd className="mt-2">
        <div className="flex flex-wrap items-center gap-2.5 text-[28px] font-semibold leading-none tracking-tight text-zinc-50">
          {children}
        </div>
        <div className="mt-2 text-xs text-zinc-400">{nota}</div>
      </dd>
    </div>
  );
}

export default function Cabecalho({ empresa: e }: { empresa: Empresa }) {
  const setor = e.setor_perfil ?? e.setor;
  return (
    <Card>
      <div className="flex items-start gap-3.5">
        <AtivoLogo ticker={e.ticker} size={48} />
        <div className="min-w-0">
          <h2 className="text-base font-semibold leading-snug text-zinc-50 sm:text-lg">
            {e.nome ?? e.ticker}
          </h2>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge>{e.ticker}</Badge>
            {e.tipo && <Badge>{TIPO[e.tipo]}</Badge>}
            {setor && setor !== e.tipo && <Badge>{setor}</Badge>}
            {e.na_watchlist && <Badge tom="brand">Na watchlist</Badge>}
          </div>
        </div>
      </div>

      <dl className="mt-5 grid grid-cols-1 gap-x-8 gap-y-5 border-t border-line pt-5 tabular-nums min-[360px]:grid-cols-2 lg:grid-cols-4">
        <Destaque
          rotulo="Preço"
          nota={e.atualizado_em ? `Atualizado em ${dataHora(e.atualizado_em)}` : "Horário não informado"}
        >
          {brl(e.preco)}
        </Destaque>
        <Destaque rotulo="Variação do dia" nota="Frente ao fechamento anterior">
          <span className={corVar(e.variacao_dia_pct)}>{pctSinal(e.variacao_dia_pct, 2)}</span>
        </Destaque>
        <Destaque
          rotulo="Nota do bot"
          nota={
            e.analise
              ? e.analise.origem === "agora"
                ? "De 0 a 10, calculada agora"
                : `De 0 a 10${e.analise.data ? `, em ${diaMesAno(e.analise.data)}` : ""}`
              : "Ainda não avaliada pelo bot"
          }
        >
          {num(e.analise?.score, 1)}
          {e.analise?.sinal && <SinalBadge sinal={e.analise.sinal} />}
        </Destaque>
        <Destaque rotulo="Dividend yield" nota="Dividendos em relação ao preço">
          {pct(e.indicadores?.dy)}
        </Destaque>
      </dl>
    </Card>
  );
}
