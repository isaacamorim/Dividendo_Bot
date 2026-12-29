// Tipos baseados no RETORNO REAL da API (snapshot é flat — sem MA200 nem
// objetos aninhados Valuation/Fundamentos/Tecnico; esses só existem no core).

export type Sinal = "BUY" | "HOLD" | "SELL";

export interface AtivoResult {
  ticker: string;
  data: string;
  preco: number | null;
  ma200: number | null;
  preco_justo: number | null;
  upside: number | null;
  dy: number | null;
  roe: number | null;
  pl: number | null;
  score: number | null;
  sinal: Sinal;
  estrategia: string;
  setor_perfil: string;
  div_estimado: number | null;
  frequencia?: "mensal" | "anual";
}

export interface ScanLatest {
  data: string;
  resultados: AtivoResult[];
  top5: AtivoResult[];
}

export interface HistoricoPonto {
  data: string;
  score: number | null;
  sinal: Sinal;
  preco: number | null;
  preco_justo: number | null;
  upside: number | null;
  dy: number | null;
  roe: number | null;
  divida_ebitda: number | null;
  payout: number | null;
  eps_growth: number | null;
}

export interface HistoricoResponse {
  ticker: string;
  serie: HistoricoPonto[];
}

export interface Posicao {
  ticker: string;
  qtd: number;
  pm: number;
  preco_atual: number;
  investido: number;
  atual: number;
  lucro_cap: number;
  rentabilidade_pct: number;
  rent_total_pct: number;
  dividendos: number;
}

export interface CarteiraResumo {
  posicoes: Posicao[];
  total_investido: number;
  total_atual: number;
  lucro_capital: number;
  rentabilidade_pct: number;
  total_dividendos: number;
  rent_total_pct: number;
  alertas: string[];
}

export interface CapitalPonto {
  data: string;
  capital: number;
}

export interface Trade {
  tipo: "COMPRA" | "VENDA";
  data: string;
  preco: number;
  qtd: number;
  lucro?: number;
  motivo?: string;
}

export interface BacktestResult {
  ticker: string;
  periodo: string;
  origem: string;
  intervalo_datas?: string;
  anos?: number;
  retorno_pct: number | null;
  cagr_pct: number | null;
  sharpe: number | null;
  max_drawdown: number | null;
  alpha_pct: number | null;
  win_rate_pct: number | null;
  n_trades: number | null;
  bh_retorno_pct?: number | null;
  trades?: Trade[];
  historico?: CapitalPonto[];
  historico_bh?: CapitalPonto[];
  nota_dados?: string | null;
  erro?: string;
}

export interface ComparativoItem {
  ticker: string;
  setor: string;
  retorno_pct: number | null;
  cagr_pct: number | null;
  alpha_pct: number | null;
  sharpe: number | null;
  win_rate_pct: number | null;
  n_trades: number | null;
  origem: string;
}

export interface ComparativoResponse {
  periodo: string;
  n_ativos: number;
  alpha_medio: number | null;
  pct_venceu_bh: number | null;
  pct_com_lucro: number | null;
  ranking: ComparativoItem[];
}

export type AlertaTipo = "NOVO_BUY" | "SAIU_BUY" | "STOP_LOSS" | "TAKE_PROFIT";

export interface Alerta {
  id: number;
  ticker: string;
  tipo: AlertaTipo | string;
  mensagem: string;
  score: number | null;
  sinal: string | null;
  lido: boolean;
  created_at: string;
}

export interface AlertasResponse {
  alertas: Alerta[];
  total_nao_lidos: number;
}

export interface GptAnalise {
  resumo: string;
  pontos_fortes: string[];
  riscos: string[];
  recomendacao: string;
  confianca: "alta" | "media" | "baixa" | string;
}

export interface GptResponse {
  disponivel: boolean;
  motivo?: string;
  ticker?: string;
  analise?: GptAnalise;
}

export interface WatchlistAtivo {
  ticker: string;
  nome: string | null;
  setor: string | null;
  setor_perfil: string | null;
  ativo: boolean;
  adicionado_em: string | null;
  nota: string | null;
}

export interface WatchlistResponse {
  ativos: WatchlistAtivo[];
  total: number;
  perfis: string[];
}

export interface WatchlistValidacao {
  valido: boolean;
  ticker: string;
  nome?: string | null;
  setor?: string | null;
  setor_perfil?: string;
  setor_detectado?: boolean;
}

export type Papel = "admin" | "gestor" | "operador" | "leitor";

export interface Me {
  username: string;
  role: Papel | string;
  active: boolean;
}

export interface UsuarioItem {
  id: number;
  username: string;
  role: string;
  active: boolean;
  created_at: string | null;
  last_login: string | null;
  created_by: string | null;
}

export interface UsuariosResponse {
  ok: boolean;
  users: UsuarioItem[];
  assignable: string[];
}
