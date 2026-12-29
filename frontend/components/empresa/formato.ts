// Números e datas em formato brasileiro. Valor ausente vira travessão.
type V = number | null | undefined;
export const VAZIO = "—";

const falta = (v: V): v is null | undefined => v == null || !Number.isFinite(v);

export const num = (v: V, casas = 2) =>
  falta(v)
    ? VAZIO
    : v.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });

export const brl = (v: V, casas = 2) =>
  falta(v)
    ? VAZIO
    : v.toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
        minimumFractionDigits: 2,
        maximumFractionDigits: Math.max(2, casas),
      });

export const pct = (v: V, casas = 1) => (falta(v) ? VAZIO : `${num(v, casas)}%`);

/** Percentual com sinal: +1,2% / -0,8% */
export const pctSinal = (v: V, casas = 1) =>
  falta(v) ? VAZIO : `${v > 0 ? "+" : ""}${pct(v, casas)}`;

export const compacto = (v: V) =>
  falta(v)
    ? VAZIO
    : v.toLocaleString("pt-BR", { notation: "compact", maximumFractionDigits: 1 });

/** Valores grandes em reais: R$ 512,3 bi */
export const brlCompacto = (v: V) =>
  falta(v)
    ? VAZIO
    : v.toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
        notation: "compact",
        maximumFractionDigits: 1,
      });

/** Verde para ganho, vermelho para perda, neutro para zero ou sem dado. */
export const corVar = (v: V) => (falta(v) || v === 0 ? "text-zinc-50" : v > 0 ? "text-up" : "text-down");

// Datas "AAAA-MM-DD" são lidas pelo texto: passar por Date trocaria o dia pelo fuso.
const partes = (iso: string) => iso.slice(0, 10).split("-");
export const diaMesAno = (iso: string | null | undefined) =>
  iso ? partes(iso).reverse().join("/") : VAZIO;
export const diaMes = (iso: string) => partes(iso).slice(1).reverse().join("/");
export const mesAno = (iso: string) => {
  const [a, m] = partes(iso);
  return `${m}/${a.slice(2)}`;
};

export const dataHora = (iso: string) => {
  const d = new Date(iso);
  if (iso.length <= 10 || Number.isNaN(d.getTime())) return diaMesAno(iso);
  return d.toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  });
};
