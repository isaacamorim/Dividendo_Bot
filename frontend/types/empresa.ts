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

/** Complementares: a API pode não mandar o objeto, e qualquer valor pode ser null. */
export interface IndicadoresExtras {
  vpa: Num;
  psr: Num;
  ev_ebitda: Num;
  margem_bruta: Num;
  margem_ebitda: Num;
  margem_operacional: Num;
  margem_liquida: Num;
  roa: Num;
  crescimento_receita: Num;
  liquidez_corrente: Num;
  divida_liquida_ebitda: Num;
  divida_bruta_patrimonio: Num;
  valor_mercado: Num;
  receita_12m: Num;
  lucro_12m: Num;
  ebitda_12m: Num;
  divida_bruta: Num;
  caixa: Num;
  divida_liquida: Num;
  volume_financeiro_medio: Num;
}

export type Janela = "1m" | "3m" | "6m" | "12m" | "24m";
export type MetodoPreco = "graham" | "ddm" | "pl_justo";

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
  indicadores_extras?: Partial<IndicadoresExtras> | null;
  /** Variação em %, com proventos. */
  rentabilidade?: Partial<Record<Janela, Num>> | null;
  valuation: {
    preco_justo: Num;
    upside: Num;
    div_estimado: Num;
    metodos?: Partial<Record<MetodoPreco, Num>> | null;
  } | null;
  analise: {
    score: Num;
    sinal: Sinal | null;
    estrategia: string | null;
    data: string | null;
    /** "scan": nota gravada. "agora": calculada na hora, fora do histórico. */
    origem?: "scan" | "agora";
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

export interface ContaCotas {
  rendimento: number;
  cotas: number;
  investimento: number;
}

export interface ProventosResponse {
  ticker: string;
  total_12m: Num;
  dy_12m: Num;
  media_anual_5a: Num;
  crescimento_5a_pct: Num;
  /** Média dos anos fechados que existem, para quando faltam os 5 completos. */
  media_disponivel?: { anos: number; valor: number } | null;
  frequencia: string | null;
  por_ano: { ano: number; total: number; parcial: boolean }[] | null;
  pagamentos: { data_com: string; valor: number }[] | null;
  /** Em quantos dos últimos `anos` houve data-com em cada mês. Não é o mês do pagamento. */
  radar?: { anos: number; meses: { mes: number; vezes: number }[]; aviso: string } | null;
  preco_teto_bazin?: {
    valor: number;
    yield_alvo_pct: number;
    preco_atual: number;
    diferenca_pct: number;
    aviso: string;
  } | null;
  /** Só FII que paga todo mês. */
  numero_magico?: {
    preco_atual: number;
    ultimo: ContaCotas & { data_com: string };
    media_12m: ContaCotas;
    aviso: string;
  } | null;
  avisos: string[] | null;
}

export type PeriodoComparacao = "1a" | "2a" | "5a" | "10a";

export interface SerieComparacao {
  /** A primeira série traz o código da própria empresa; as demais, CDI, IPCA, IBOV... */
  codigo: string;
  nome: string;
  variacao_pct: Num;
  valor_final_1000: Num;
  pontos: { data: string; variacao_pct: Num }[];
}

export interface ComparacaoResponse {
  ticker: string;
  periodo: PeriodoComparacao;
  inicio: string | null;
  series: SerieComparacao[];
  avisos: string[] | null;
}
