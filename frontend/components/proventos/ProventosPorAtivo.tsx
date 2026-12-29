import { ProventosPorAtivo as Linha } from "@/types/proventos";
import { Ticker } from "@/components/AtivoLogo";
import Badge from "@/components/ui/Badge";
import Table, { thCls, trCls } from "@/components/ui/Table";
import { dataBr, inteiro, pct, reais } from "./formato";

const COLUNAS = [
  "Ativo",
  "Qtd",
  "Investido",
  "Total recebido",
  "Últimos 12 meses",
  "Yield s/ custo",
  "Renda anual est.",
  "Último receb.",
];
const td = "whitespace-nowrap px-2 py-2 text-right xl:px-3";

const Nome = ({ a }: { a: Linha }) => (
  <span className="inline-flex items-center gap-2 align-middle">
    <Ticker ticker={a.ticker} />
    {a.quantidade === 0 && <Badge>Fora da carteira</Badge>}
  </span>
);

export default function ProventosPorAtivo({ ativos }: { ativos: Linha[] }) {
  return (
    <>
      <Table
        className="hidden md:block"
        colunas={COLUNAS.map((c, i) => (
          <th key={c} scope="col" className={`${thCls} ${i ? "!text-right" : ""}`}>
            {c}
          </th>
        ))}
      >
        {ativos.map((a) => (
          <tr key={a.ticker} className={trCls}>
            <td className="px-2 py-2 xl:px-3">
              <Nome a={a} />
            </td>
            <td className={td}>{inteiro(a.quantidade)}</td>
            <td className={td}>{reais(a.investido)}</td>
            <td className={`${td} font-semibold text-zinc-50`}>{reais(a.recebido_total)}</td>
            <td className={td}>{reais(a.recebido_12m)}</td>
            <td className={td}>{pct(a.yield_custo_pct)}</td>
            <td className={td}>{reais(a.renda_anual_estimada)}</td>
            <td className={td}>{a.ultimo_recebimento ? dataBr(a.ultimo_recebimento) : "—"}</td>
          </tr>
        ))}
      </Table>

      <ul className="space-y-3 md:hidden">
        {ativos.map((a) => (
          <li
            key={a.ticker}
            className="painel rounded-brand border border-line bg-surface-2 p-4 tabular-nums"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Nome a={a} />
              <span className="text-sm font-semibold text-zinc-50">{reais(a.recebido_total)}</span>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              {[
                ["Últimos 12 meses", reais(a.recebido_12m)],
                ["Yield s/ custo", pct(a.yield_custo_pct)],
                ["Renda anual est.", reais(a.renda_anual_estimada)],
                ["Investido", reais(a.investido)],
                ["Quantidade", inteiro(a.quantidade)],
                ["Último receb.", a.ultimo_recebimento ? dataBr(a.ultimo_recebimento) : "—"],
              ].map(([rotulo, valor]) => (
                <div key={rotulo}>
                  <dt className="text-xs text-zinc-400">{rotulo}</dt>
                  <dd className="text-zinc-200">{valor}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}
