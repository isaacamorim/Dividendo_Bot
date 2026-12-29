import { Empresa, MetodoPreco } from "@/types/empresa";
import Card from "@/components/ui/Card";
import { brl, corVar, pct, pctSinal } from "./formato";
import { Vazio } from "./Estados";

function Barra({ rotulo, valor, max, cor }: { rotulo: string; valor: number; max: number; cor: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-[13px]">
        <span className="text-zinc-300">{rotulo}</span>
        <span className="font-semibold tabular-nums text-zinc-50">{brl(valor)}</span>
      </div>
      <div className="mt-1.5 h-2.5 rounded-r bg-zinc-800" aria-hidden>
        <div className={`h-full rounded-r ${cor}`} style={{ width: `${(valor / max) * 100}%` }} />
      </div>
    </div>
  );
}

const METODOS: Record<MetodoPreco, string> = {
  graham: "Pelo lucro e patrimônio (Graham)",
  ddm: "Pelos dividendos",
  pl_justo: "Pelo P/L típico do setor",
};

function PrecoJusto({ empresa: e }: { empresa: Empresa }) {
  const justo = e.valuation?.preco_justo;
  if (e.preco == null || e.preco <= 0 || justo == null || justo <= 0) {
    return (
      <Vazio>O bot não tem dados suficientes para estimar um preço justo para este ativo.</Vazio>
    );
  }
  const upside = e.valuation?.upside ?? (justo / e.preco - 1) * 100;
  const max = Math.max(e.preco, justo);
  const metodos = (Object.keys(METODOS) as MetodoPreco[]).flatMap((m) => {
    const valor = e.valuation?.metodos?.[m];
    return valor == null ? [] : [{ nome: METODOS[m], valor }];
  });
  return (
    <div className="space-y-4">
      <p className="text-sm text-zinc-300">
        {Math.abs(upside) < 0.5 ? (
          "A estimativa está praticamente igual ao preço atual."
        ) : (
          <>
            A estimativa está{" "}
            <strong className={`font-semibold ${corVar(upside)}`}>{pct(Math.abs(upside))}</strong>{" "}
            {upside > 0 ? "acima" : "abaixo"} do preço atual.
          </>
        )}
      </p>
      <Barra rotulo="Preço atual" valor={e.preco} max={max} cor="bg-brand-500" />
      <Barra rotulo="Preço justo estimado" valor={justo} max={max} cor="bg-zinc-400" />
      {metodos.length > 0 && (
        <dl className="space-y-1.5 border-t border-line pt-3 text-[13px]">
          {metodos.map((m) => (
            <div key={m.nome} className="flex justify-between gap-3">
              <dt className="text-zinc-400">{m.nome}</dt>
              <dd className="whitespace-nowrap tabular-nums text-zinc-200">{brl(m.valor)}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className="text-xs leading-relaxed text-zinc-400">
        {metodos.length > 1
          ? "O preço justo é a média ponderada dessas contas."
          : "Preço justo é uma conta do bot com base em lucro, patrimônio e dividendos."}{" "}
        É uma estimativa, não uma previsão.
      </p>
    </div>
  );
}

function Faixa({ empresa: e }: { empresa: Empresa }) {
  const min = e.faixa_52s?.min;
  const max = e.faixa_52s?.max;
  if (e.preco == null || min == null || max == null || max <= min) {
    return <Vazio>Sem preços suficientes para mostrar a faixa das últimas 52 semanas.</Vazio>;
  }
  const pos = Math.min(100, Math.max(0, ((e.preco - min) / (max - min)) * 100));
  const doTopo = (e.preco / max - 1) * 100;
  const doFundo = (e.preco / min - 1) * 100;
  return (
    <div className="space-y-4">
      <p className="text-sm text-zinc-300">
        O preço atual, <strong className="font-semibold text-zinc-50">{brl(e.preco)}</strong>, está{" "}
        {pos >= 66
          ? "mais perto da máxima do último ano."
          : pos <= 33
            ? "mais perto da mínima do último ano."
            : "no meio da faixa do último ano."}
      </p>
      <div className="px-2 pb-1 pt-3" aria-hidden>
        <div className="relative h-2.5 rounded-full bg-zinc-800">
          <div
            className="absolute top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-surface-2 bg-brand-500"
            style={{ left: `${pos}%` }}
          />
        </div>
      </div>
      <dl className="flex justify-between gap-3 text-[13px] tabular-nums">
        <div>
          <dt className="text-zinc-400">Mínima</dt>
          <dd className="font-semibold text-zinc-50">{brl(min)}</dd>
        </div>
        <div className="text-right">
          <dt className="text-zinc-400">Máxima</dt>
          <dd className="font-semibold text-zinc-50">{brl(max)}</dd>
        </div>
      </dl>
      <p className="text-xs leading-relaxed text-zinc-400">
        {pctSinal(doFundo)} em relação à mínima e {pctSinal(doTopo)} em relação à máxima de 52
        semanas.
      </p>
    </div>
  );
}

export default function PrecoReferencias({ empresa }: { empresa: Empresa }) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card titulo="Preço atual e preço justo">
        <PrecoJusto empresa={empresa} />
      </Card>
      <Card titulo="Faixa de 52 semanas">
        <Faixa empresa={empresa} />
      </Card>
    </div>
  );
}
