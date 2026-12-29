import { ProventosResponse } from "@/types/empresa";
import { brl } from "./formato";

const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const RENDIMENTO_BAZIN = 0.06;

/** Em que meses a empresa costuma ter data-com, contando os últimos 5 anos completos. */
export function Radar({ d }: { d: ProventosResponse }) {
  const anos = (d.por_ano ?? [])
    .filter((a) => !a.parcial)
    .map((a) => a.ano)
    .sort((a, b) => a - b)
    .slice(-5);
  const vezes = MESES.map(
    (_, m) =>
      new Set(
        (d.pagamentos ?? [])
          .filter((p) => Number(p.data_com.slice(5, 7)) === m + 1)
          .map((p) => Number(p.data_com.slice(0, 4)))
          .filter((ano) => anos.includes(ano)),
      ).size,
  );
  if (!anos.length || vezes.every((v) => v === 0)) return null;
  const periodo = anos.length === 1 ? `em ${anos[0]}` : `de ${anos[0]} a ${anos[anos.length - 1]}`;
  return (
    <section>
      <h3 className="text-sm font-medium text-zinc-100">Radar de dividendos</h3>
      <p className="mt-1 text-xs leading-relaxed text-zinc-400">
        Em quantos anos houve data-com em cada mês, {periodo}. Quanto mais azul, mais frequente. O
        passado não garante as próximas datas.
      </p>
      <ol className="mt-3 grid grid-cols-4 gap-1.5 sm:grid-cols-6 lg:grid-cols-12">
        {vezes.map((v, m) => (
          <li
            key={MESES[m]}
            className="rounded-md border border-line py-2.5 text-center"
            style={{ backgroundColor: `rgb(var(--blue-500) / ${(v / anos.length) * 0.45})` }}
          >
            <div className={`text-[13px] font-medium ${v ? "text-zinc-50" : "text-zinc-400"}`}>
              {MESES[m]}
            </div>
            <div className={`text-[11px] tabular-nums ${v ? "text-zinc-200" : "text-zinc-400"}`}>
              {v} de {anos.length}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Preço-teto de Bazin: o preço em que a média de dividendos renderia 6% ao ano. */
export function PrecoTeto({
  media,
  preco,
}: {
  media: number | null;
  preco: number | null | undefined;
}) {
  if (media == null || media <= 0) return null;
  const teto = media / RENDIMENTO_BAZIN;
  return (
    <section className="rounded-md border border-line bg-surface px-4 py-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="text-sm font-medium text-zinc-100">Preço-teto de Bazin</h3>
        <p className="text-lg font-semibold tabular-nums text-zinc-50">{brl(teto)}</p>
      </div>
      <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
        Preço em que a média de dividendos dos últimos 5 anos ({brl(media)}) renderia 6% ao ano.
        {preco != null && ` O preço atual é ${brl(preco)}.`} Anos com dividendos fora do comum
        aumentam essa conta. É uma referência de estudo, não uma recomendação.
      </p>
    </section>
  );
}
