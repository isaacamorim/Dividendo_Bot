import { ContaCotas, ProventosResponse } from "@/types/empresa";
import { brl, diaMesAno, num } from "./formato";

const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

const tituloCls = "text-sm font-medium text-zinc-100";
const notaCls = "text-xs leading-relaxed text-zinc-400";
const caixaCls = "rounded-md border border-line bg-surface px-4 py-3.5";

/** Em que meses a empresa costuma ter data-com. */
export function Radar({ radar }: { radar: ProventosResponse["radar"] }) {
  if (!radar || radar.anos < 1) return null;
  const { anos, meses, aviso } = radar;
  return (
    <section>
      <h3 className={tituloCls}>Radar de dividendos</h3>
      <p className={`mt-1 ${notaCls}`}>
        {anos === 1
          ? "Meses em que houve data-com no último ano."
          : `Em quantos dos últimos ${anos} anos houve data-com em cada mês. Quanto mais azul, mais frequente.`}
      </p>
      <ol className="mt-3 grid grid-cols-4 gap-1.5 sm:grid-cols-6 lg:grid-cols-12">
        {meses.map(({ mes, vezes }) => (
          <li
            key={mes}
            className="rounded-md border border-line py-2.5 text-center"
            style={{ backgroundColor: `rgb(var(--blue-500) / ${(vezes / anos) * 0.45})` }}
          >
            <div className={`text-[13px] font-medium ${vezes ? "text-zinc-50" : "text-zinc-400"}`}>
              {MESES[mes - 1]}
            </div>
            <div
              className={`text-[11px] tabular-nums ${vezes ? "text-zinc-200" : "text-zinc-400"}`}
            >
              {vezes} de {anos}
            </div>
          </li>
        ))}
      </ol>
      <p className={`mt-2 ${notaCls}`}>{aviso}</p>
    </section>
  );
}

/** Sem verde nem vermelho de propósito: anos extraordinários distorcem a conta. */
export function PrecoTeto({ teto }: { teto: ProventosResponse["preco_teto_bazin"] }) {
  if (!teto) return null;
  return (
    <section className={caixaCls}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className={tituloCls}>Preço-teto de Bazin</h3>
        <p className="text-lg font-semibold tabular-nums text-zinc-50">{brl(teto.valor)}</p>
      </div>
      <p className={`mt-1.5 ${notaCls}`}>
        Preço em que a média de dividendos dos últimos 5 anos renderia {num(teto.yield_alvo_pct, 0)}
        % ao ano. O preço atual é {brl(teto.preco_atual)}. {teto.aviso}
      </p>
    </section>
  );
}

function Conta({
  titulo,
  conta,
  qtd,
}: {
  titulo: string;
  conta: ContaCotas;
  qtd: number | null | undefined;
}) {
  const faltam = qtd ? Math.max(0, conta.cotas - qtd) : null;
  return (
    <div className="min-w-0">
      <dt className="text-[13px] text-zinc-400">{titulo}</dt>
      <dd className="mt-1">
        <div className="text-lg font-semibold tabular-nums text-zinc-50">
          {num(conta.cotas, 0)} {conta.cotas === 1 ? "cota" : "cotas"}
        </div>
        <div className="mt-0.5 text-xs leading-relaxed tabular-nums text-zinc-400">
          {brl(conta.investimento)} investidos, com {brl(conta.rendimento, 4)} por cota ao mês.
        </div>
        {faltam != null && (
          <div className="mt-1 text-[13px] tabular-nums text-zinc-200">
            {faltam === 0
              ? `Você já tem ${num(qtd, 0)}.`
              : `Você tem ${num(qtd, 0)}, ${faltam === 1 ? "falta" : "faltam"} ${num(faltam, 0)}.`}
          </div>
        )}
      </dd>
    </div>
  );
}

/** Quantas cotas fazem o rendimento de um mês pagar uma cota nova. */
export function NumeroMagico({
  magico,
  qtd,
}: {
  magico: ProventosResponse["numero_magico"];
  qtd: number | null | undefined;
}) {
  if (!magico) return null;
  return (
    <section className={caixaCls}>
      <h3 className={tituloCls}>Número mágico</h3>
      <p className={`mt-1 ${notaCls}`}>
        Quantas cotas são necessárias para o rendimento de um mês comprar mais uma, com a cota a{" "}
        {brl(magico.preco_atual)}.
      </p>
      <dl className="mt-3 grid gap-x-8 gap-y-4 sm:grid-cols-2">
        <Conta
          titulo={`Pelo último rendimento (data-com ${diaMesAno(magico.ultimo.data_com)})`}
          conta={magico.ultimo}
          qtd={qtd}
        />
        <Conta titulo="Pela média de 12 meses" conta={magico.media_12m} qtd={qtd} />
      </dl>
      <p className={`mt-3 ${notaCls}`}>{magico.aviso}</p>
    </section>
  );
}
