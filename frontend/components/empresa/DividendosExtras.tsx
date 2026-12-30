import { ContaCotas, ProventosResponse } from "@/types/empresa";
import Barra from "./Barra";
import { Recolhido } from "./Estados";
import { brl, diaMesAno, num } from "./formato";

const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

const tituloCls = "text-sm font-medium text-zinc-100";
const notaCls = "text-xs leading-relaxed text-zinc-400";
const caixaCls = "rounded-md border border-line bg-surface px-4 py-3.5";

/** Em que meses a empresa costuma ter data-com. */
export function Radar({ radar }: { radar: ProventosResponse["radar"] }) {
  if (!radar || radar.anos < 1) return null;
  const { anos, meses, aviso } = radar;
  // Doze quadros iguais não dizem mais que uma frase.
  const todoMes = meses.length === 12 && meses.every((m) => m.vezes === anos);
  return (
    <section>
      <h4 className={tituloCls}>Radar de dividendos</h4>
      {todoMes ? (
        <p className="mt-1.5 text-sm text-zinc-300">
          Teve data-com em todos os meses{" "}
          {anos === 1 ? "do último ano." : `dos últimos ${anos} anos.`}
        </p>
      ) : (
        <>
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
                <div
                  className={`text-[13px] font-medium ${vezes ? "text-zinc-50" : "text-zinc-400"}`}
                >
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
        </>
      )}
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
        <h4 className={tituloCls}>Preço-teto de Bazin</h4>
        <p className="text-lg font-semibold tabular-nums text-zinc-50">{brl(teto.valor)}</p>
      </div>
      <p className={`mt-1.5 ${notaCls}`}>
        Preço em que a média de dividendos dos últimos 5 anos renderia {num(teto.yield_alvo_pct, 0)}
        % ao ano. O preço atual é {brl(teto.preco_atual)}. {teto.aviso}
      </p>
    </section>
  );
}

function Conta({ conta }: { conta: ContaCotas }) {
  return (
    <>
      <p className="text-2xl font-semibold tabular-nums tracking-tight text-zinc-50">
        {num(conta.cotas, 0)} {conta.cotas === 1 ? "cota" : "cotas"}
      </p>
      <p className={`mt-1 ${notaCls}`}>
        {brl(conta.investimento)} investidos, com {brl(conta.rendimento, 4)} por cota ao mês.
      </p>
    </>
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
  const { cotas } = magico.media_12m;
  const faltam = qtd ? Math.max(0, cotas - qtd) : 0;
  return (
    <section className={caixaCls}>
      <h4 className={tituloCls}>Número mágico</h4>
      <p className={`mb-3 mt-1 ${notaCls}`}>
        Quantas cotas são necessárias para o rendimento de um mês comprar mais uma, com a cota a{" "}
        {brl(magico.preco_atual)}. Pela média de 12 meses:
      </p>
      <Conta conta={magico.media_12m} />
      {!!qtd && (
        <div className="mt-4">
          <Barra
            rotulo={faltam ? "Suas cotas" : "Você já chegou lá"}
            texto={`${num(qtd, 0)} de ${num(cotas, 0)}`}
            valor={qtd}
            max={cotas}
          />
          {faltam > 0 && (
            <p className={`mt-1.5 ${notaCls}`}>
              {faltam === 1 ? "Falta 1 cota." : `Faltam ${num(faltam, 0)} cotas.`}
            </p>
          )}
        </div>
      )}
      <div className="mt-2">
        <Recolhido titulo={`Ver pelo último rendimento (${diaMesAno(magico.ultimo.data_com)})`}>
          <Conta conta={magico.ultimo} />
        </Recolhido>
      </div>
      <p className={`mt-2 ${notaCls}`}>{magico.aviso}</p>
    </section>
  );
}
