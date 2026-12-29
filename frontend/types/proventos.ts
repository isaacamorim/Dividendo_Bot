// Contratos de /proventos. Percentuais em pontos (6.5 = 6,5%); datas AAAA-MM-DD.

export interface ProventoAno {
  ano: number;
  total: number;
  parcial: boolean;
}

/** GET /proventos/{ticker} */
export interface ProventosAtivo {
  ticker: string;
  total_12m: number | null;
  dy_12m: number | null;
  media_anual_5a: number | null;
  /** Crescimento composto ao ano, entre anos fechados. */
  crescimento_5a_pct: number | null;
  frequencia: "mensal" | "trimestral" | "semestral" | "anual" | "irregular" | null;
  por_ano: ProventoAno[];
  pagamentos: { data_com: string; valor: number; data_ex?: string }[];
  avisos: string[];
  /** Média dos anos fechados que existem, quando são menos de 5. */
  media_disponivel?: { anos: number; valor: number } | null;
  /** Em quantos dos últimos `anos` houve data-com em cada mês (1 a 12). Não é o mês do pagamento. */
  radar?: { anos: number; meses: { mes: number; vezes: number }[]; aviso: string } | null;
  /** Cotas para o rendimento de um mês comprar uma cota nova. Só FII que paga todo mês. */
  numero_magico?: {
    preco_atual: number;
    ultimo: { rendimento: number; cotas: number; investimento: number; data_com: string };
    media_12m: { rendimento: number; cotas: number; investimento: number };
    aviso: string;
  } | null;
  /** Média anual de 5 anos dividida por 6%. null sem 5 anos completos. */
  preco_teto_bazin?: {
    valor: number;
    yield_alvo_pct: number;
    preco_atual: number;
    /** Quanto o teto está acima (+) ou abaixo (-) do preço atual. */
    diferenca_pct: number;
    aviso: string;
  } | null;
}

export interface ProventosPorAtivo {
  ticker: string;
  /** 0 = já saiu da carteira. */
  quantidade: number;
  investido: number;
  recebido_total: number;
  recebido_12m: number;
  yield_custo_pct: number | null;
  proventos_12m_por_acao: number | null;
  renda_anual_estimada: number | null;
  ultimo_recebimento: string | null;
}

export interface ProventoNaoRegistrado {
  ticker: string;
  data_com: string;
  data_ex: string;
  valor_por_acao: number;
  /** Ações que o usuário já tinha antes da data-ex. */
  quantidade: number;
  quantidade_atual: number;
  total_estimado: number;
  recente: boolean;
  registro_parecido: { data_pagamento: string; valor_por_acao: number } | null;
}

/** GET /proventos/carteira */
export interface ProventosCarteira {
  recebido_total: number;
  recebido_12m: number;
  investido: number;
  yield_custo_pct: number | null;
  renda_anual_estimada: number | null;
  por_mes: { mes: string; total: number }[];
  por_ano: ProventoAno[];
  por_ativo: ProventosPorAtivo[];
  nao_registrados: ProventoNaoRegistrado[];
  avisos: string[];
}
