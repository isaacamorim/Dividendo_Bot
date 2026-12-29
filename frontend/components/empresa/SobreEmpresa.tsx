import { BalancosResponse } from "@/types/empresa";
import Card from "@/components/ui/Card";
import Icon, { IconName } from "@/components/ui/Icon";
import Barra from "./Barra";
import { brlCompacto, compacto, diaMesAno, num, pct } from "./formato";

const MARCA = (ok: boolean | null): { icone: IconName; cor: string; texto: string } =>
  ok == null
    ? { icone: "minus", cor: "text-zinc-400", texto: "Sem dado" }
    : ok
      ? { icone: "check", cor: "text-up", texto: "Atende" }
      : { icone: "x", cor: "text-down", texto: "Não atende" };

export function Checklist({ itens }: { itens: BalancosResponse["checklist"] }) {
  if (!itens.length) return null;
  const avaliados = itens.filter((i) => i.ok != null);
  return (
    <Card
      titulo="Checklist da empresa"
      direita={
        <span className="whitespace-nowrap text-[13px] tabular-nums text-zinc-300">
          {avaliados.filter((i) => i.ok).length} de {avaliados.length}
        </span>
      }
    >
      <ul className="grid gap-x-8 sm:grid-cols-2">
        {itens.map((i) => {
          const m = MARCA(i.ok);
          return (
            <li key={i.id} className="flex items-start gap-2.5 border-t border-line py-3">
              <Icon name={m.icone} size={18} className={`mt-px ${m.cor}`} />
              <div className="min-w-0 text-[13px]">
                <span className="sr-only">{m.texto}: </span>
                <span className="text-zinc-100">{i.texto}</span>
                <div className="mt-0.5 text-xs text-zinc-400">{i.detalhe ?? "Sem dado"}</div>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs leading-relaxed text-zinc-400">
        São fatos sobre o passado da empresa, medidos por critérios fixos. Atender a muitos itens não
        quer dizer que ela seja um bom investimento para você.
      </p>
    </Card>
  );
}

export function Acionistas({ lista }: { lista: BalancosResponse["acionistas"] }) {
  const validos = lista.filter((a) => a.total_pct != null);
  if (!validos.length) return null;
  const temPn = validos.some((a) => (a.pn_pct ?? 0) > 0);
  return (
    <Card titulo="Quem são os donos">
      <div className="space-y-3.5">
        {validos.map((a) => (
          <div key={a.nome}>
            <Barra
              rotulo={a.nome}
              texto={pct(a.total_pct, 2)}
              valor={a.total_pct ?? 0}
              max={100}
              cor={a.nome === "Outros" ? "bg-zinc-500" : undefined}
            />
            {temPn && (
              <div className="mt-1 text-xs tabular-nums text-zinc-400">
                {pct(a.on_pct, 2)} das ON e {pct(a.pn_pct, 2)} das PN
              </div>
            )}
          </div>
        ))}
      </div>
      <p className="mt-4 text-xs leading-relaxed text-zinc-400">
        Parte de cada um no total de ações.
        {temPn && " ON dá direito a voto; PN costuma ter preferência nos dividendos."}
      </p>
    </Card>
  );
}

export function Sobre({ sobre: s }: { sobre: BalancosResponse["sobre"] }) {
  if (!s) return null;
  const itens = [
    { nome: "CNPJ", valor: s.cnpj },
    { nome: "Segmento na bolsa", valor: s.segmento },
    { nome: "Na bolsa desde", valor: s.na_bolsa_desde && diaMesAno(s.na_bolsa_desde) },
    { nome: "Total de ações", valor: s.acoes != null && compacto(s.acoes) },
    { nome: "Ações em circulação", valor: s.free_float != null && pct(s.free_float) },
    { nome: "Acionistas pessoas físicas", valor: s.acionistas_pf != null && num(s.acionistas_pf, 0) },
    {
      nome: "Negociado por dia, em média",
      valor: s.liquidez_diaria != null && brlCompacto(s.liquidez_diaria),
    },
  ].filter((i) => i.valor);
  if (!itens.length) return null;
  return (
    <Card titulo="Sobre a empresa">
      <dl className="text-[13px]">
        {itens.map((i) => (
          <div
            key={i.nome}
            className="flex justify-between gap-4 border-t border-line py-2.5 first:border-t-0 first:pt-0"
          >
            <dt className="text-zinc-400">{i.nome}</dt>
            <dd className="text-right font-medium tabular-nums text-zinc-100">{i.valor}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
