// Números e datas em formato brasileiro.
const num = (min: number, max: number) =>
  new Intl.NumberFormat("pt-BR", { minimumFractionDigits: min, maximumFractionDigits: max });

const DOIS = num(2, 2);
const ATE_SEIS = num(2, 6);

export const reais = (v: number | null) => (v == null ? "—" : `R$ ${DOIS.format(v)}`);
export const reaisPorAcao = (v: number) => `R$ ${ATE_SEIS.format(v)}`;
export const pct = (v: number | null) => (v == null ? "—" : `${DOIS.format(v)}%`);
export const inteiro = (v: number) => v.toLocaleString("pt-BR");
export const dataBr = (iso: string) => iso.split("-").reverse().join("/");

/** Hoje no fuso de quem usa, em AAAA-MM-DD. */
export const hojeIso = () => {
  const d = new Date();
  const dd = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${dd(d.getMonth() + 1)}-${dd(d.getDate())}`;
};

/** "1.234,56", "0,5" ou "0.5" → número; NaN se não for um valor. */
export const lerNumero = (texto: string) => {
  const t = texto.trim();
  if (!t) return NaN;
  return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
};
