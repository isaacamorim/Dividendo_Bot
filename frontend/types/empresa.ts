// Contrato das APIs da página de detalhes. Percentuais em pontos, datas ISO.
// Qualquer dado de mercado pode faltar, por isso quase tudo aceita null.
import { Sinal } from "@/types";

type Num = number | null;

export interface Indicadores {
  dy: Num;
  pl: Num;
  pvp: Num;
  roe: Num;
  lpa: Num;
  payout: Num;
  divida_ebitda: Num;
  eps_growth: Num;
  beta: Num;
}

export interface Tecnico {
  ma50: Num;
  ma200: Num;
  momentum_3m: Num;
  momentum_12m: Num;
  suporte: Num;
  resistencia: Num;
  tendencia: "ALTA" | "BAIXA" | null;
}

export interface MinhaPosicao {
  qtd: Num;
  pm: Num;
  investido: Num;
  atual: Num;
  rentabilidade_pct: Num;
  dividendos: Num;
  rent_total_pct: Num;
}

export interface Empresa {
  ticker: string;
  nome: string | null;
  setor: string | null;
  setor_perfil: string | null;
  tipo: "ACAO" | "FII" | null;
  na_watchlist: boolean;
  preco: Num;
  variacao_dia_pct: Num;
  atualizado_em: string | null;
  faixa_52s: { min: Num; max: Num } | null;
  indicadores: Indicadores | null;
  valuation: { preco_justo: Num; upside: Num; div_estimado: Num } | null;
  analise: {
    score: Num;
    sinal: Sinal | null;
    estrategia: string | null;
    data: string | null;
  } | null;
  tecnico: Tecnico | null;
  minha_posicao: MinhaPosicao | null;
  avisos: string[] | null;
}

export type Periodo = "1m" | "6m" | "1a" | "5a" | "max";

export interface PontoPreco {
  data: string;
  fechamento: Num;
  volume: Num;
  ma50: Num;
  ma200: Num;
}

export interface PrecosResponse {
  ticker: string;
  periodo: Periodo;
  /** O que cada ponto representa; os períodos longos vêm agrupados. */
  intervalo?: "dia" | "semana" | "mes";
  variacao_pct: Num;
  pontos: PontoPreco[];
  ibov: { data: string; variacao_pct: Num }[] | null;
  avisos?: string[] | null;
}

export interface ProventosResponse {
  ticker: string;
  total_12m: Num;
  dy_12m: Num;
  media_anual_5a: Num;
  crescimento_5a_pct: Num;
  frequencia: string | null;
  por_ano: { ano: number; total: number; parcial: boolean }[] | null;
  pagamentos: { data_com: string; valor: number }[] | null;
  avisos: string[] | null;
}
