import { ReactNode } from "react";
import { BalancosResponse, Empresa, ProventosResponse } from "@/types/empresa";
import AtivoLogo from "@/components/AtivoLogo";
import Badge, { SinalBadge } from "@/components/ui/Badge";
import Card from "@/components/ui/Card";
import Icon from "@/components/ui/Icon";
import { irPara } from "./Atalhos";
import { brl, corVar, dataHora, diaMesAno, num, pct, pctSinal } from "./formato";

const TIPO = { ACAO: "Ação", FII: "Fundo imobiliário" };

function Destaque({
  rotulo,
  nota,
  grande = false,
  className = "",
  children,
}: {
  rotulo: string;
  nota: ReactNode;
  grande?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`min-w-0 ${className}`}>
      <dt className="eyebrow">{rotulo}</dt>
      <dd className="mt-2">
        <div
          className={`flex min-h-[40px] flex-wrap items-center gap-x-3 gap-y-1 font-semibold leading-none tracking-tight text-zinc-50 ${
            grande ? "text-[40px]" : "text-2xl"
          }`}
        >
          {children}
        </div>
        <div className="mt-1.5 text-xs leading-relaxed text-zinc-400">{nota}</div>
      </dd>
    </div>
  );
}

export default function Cabecalho({
  empresa: e,
  proventos,
  checklist,
}: {
  empresa: Empresa;
  proventos: ProventosResponse | null;
  checklist: BalancosResponse["checklist"] | undefined;
}) {
  const setor = e.setor_perfil ?? e.setor;
  const ultimo = proventos?.pagamentos?.reduce((a, b) => (b.data_com > a.data_com ? b : a), {
    data_com: "",
    valor: 0,
  });
  const porMil =
    e.preco && proventos?.total_12m != null ? (proventos.total_12m / e.preco) * 1000 : null;
  const avaliados = checklist?.filter((i) => i.ok != null) ?? [];
  return (
    <Card>
      <div className="flex items-start gap-3.5">
        <AtivoLogo ticker={e.ticker} size={48} />
        <div className="min-w-0">
          <h2 className="text-base font-semibold leading-snug text-zinc-50 sm:text-lg">
            {e.nome ?? e.ticker}
          </h2>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {e.tipo && <Badge>{TIPO[e.tipo]}</Badge>}
            {setor && setor !== e.tipo && <Badge>{setor}</Badge>}
            {e.na_watchlist && <Badge tom="brand">Na watchlist</Badge>}
          </div>
        </div>
      </div>

      <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-line pt-5 tabular-nums lg:grid-cols-[1.7fr_1fr_1fr_1fr]">
        <Destaque
          rotulo="Preço"
          grande
          className="max-lg:col-span-2"
          nota={e.atualizado_em ? `Atualizado em ${dataHora(e.atualizado_em)}` : "Horário não informado"}
        >
          {brl(e.preco)}
          <span className={`text-lg ${corVar(e.variacao_dia_pct)}`}>
            {pctSinal(e.variacao_dia_pct, 2)}
            <span className="ml-1.5 text-xs font-normal tracking-normal text-zinc-400">no dia</span>
          </span>
        </Destaque>
        <Destaque rotulo="Dividend yield" nota="Dividendos de 12 meses em relação ao preço">
          {pct(e.indicadores?.dy)}
        </Destaque>
        {ultimo?.data_com && (
          <Destaque
            rotulo="Último dividendo"
            nota={`Data-com ${diaMesAno(ultimo.data_com)}${proventos?.frequencia ? `, frequência ${proventos.frequencia}` : ""}`}
          >
            {brl(ultimo.valor)}
          </Destaque>
        )}
        <Destaque
          rotulo="Nota do bot"
          className={ultimo?.data_com ? "max-lg:col-span-2" : ""}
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
      </dl>

      {(porMil != null || avaliados.length > 0) && (
        <div className="mt-5 flex flex-col gap-x-6 gap-y-2 rounded-md border border-brand-500/25 bg-brand-500/10 px-4 py-3 text-sm leading-relaxed text-zinc-200 md:flex-row md:items-center md:justify-between">
          {porMil != null && (
            <p>
              A cada R$ 1.000 em {e.ticker} no preço de hoje, os dividendos dos últimos 12 meses
              somam{" "}
              <strong className="whitespace-nowrap font-semibold text-zinc-50">{brl(porMil)}</strong>
              , sem descontar impostos.
            </p>
          )}
          {avaliados.length > 0 && (
            <button
              type="button"
              onClick={() => irPara("indicadores")}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-2 text-left font-medium text-brand-300 underline-offset-4 hover:underline sm:min-h-[32px]"
            >
              <Icon name="check" />
              Checklist: atende {avaliados.filter((i) => i.ok).length} de {avaliados.length}
            </button>
          )}
        </div>
      )}
    </Card>
  );
}
