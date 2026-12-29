"use client";

import Link from "next/link";
import { Empresa } from "@/types/empresa";
import { useApi } from "@/hooks/useApi";
import Shell from "@/components/Shell";
import { botaoCls } from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { Avisos, ErroBloco, Esqueleto } from "./Estados";
import BotaoGpt from "./BotaoGpt";
import Cabecalho from "./Cabecalho";
import ComparacaoCard from "./ComparacaoCard";
import EvolucaoNota from "./EvolucaoNota";
import GraficoPreco from "./GraficoPreco";
import IndicadoresCard from "./IndicadoresCard";
import MinhaPosicaoCard from "./MinhaPosicaoCard";
import NegocioCards from "./NegocioCards";
import PrecoReferencias from "./PrecoReferencias";
import ProventosCard from "./ProventosCard";
import Rentabilidade from "./Rentabilidade";

export default function EmpresaDetalhe({ ticker }: { ticker: string }) {
  const { dados, erro, carregando, tentarDeNovo } = useApi<Empresa>(
    `/empresa/${encodeURIComponent(ticker)}`,
  );

  if (erro === "nao_encontrado") {
    return (
      <Shell titulo="Empresa não encontrada">
        <Card className="space-y-4 text-sm text-zinc-300">
          <p>
            Não achamos nenhum ativo com o código{" "}
            <strong className="break-all font-semibold text-zinc-50">{ticker}</strong>. Confira se
            ele está escrito como na bolsa, por exemplo PETR4 ou HGLG11.
          </p>
          <Link href="/dashboard" className={botaoCls()}>
            Voltar ao painel
          </Link>
        </Card>
      </Shell>
    );
  }

  return (
    <Shell titulo={`Detalhes de ${ticker}`} acoes={<BotaoGpt ticker={ticker} />}>
      {carregando ? (
        <Esqueleto texto="Carregando dados da empresa..." altura="h-40" />
      ) : dados ? (
        <>
          <Cabecalho empresa={dados} />
          <Avisos avisos={dados.avisos} />
        </>
      ) : (
        <Card>
          <ErroBloco
            texto="Não conseguimos carregar os dados da empresa agora. O restante da página continua funcionando."
            onTentar={tentarDeNovo}
          />
        </Card>
      )}

      <GraficoPreco ticker={ticker} />

      {dados && (
        <>
          <Rentabilidade valores={dados.rentabilidade} />
          <PrecoReferencias empresa={dados} />
          {dados.minha_posicao && <MinhaPosicaoCard posicao={dados.minha_posicao} />}
          <ComparacaoCard ticker={ticker} fii={dados.tipo === "FII"} />
          <IndicadoresCard empresa={dados} />
          <NegocioCards empresa={dados} />
        </>
      )}

      <ProventosCard ticker={ticker} qtd={dados?.minha_posicao?.qtd} />
      <EvolucaoNota ticker={ticker} />

      <p className="border-t border-line pt-4 text-xs leading-relaxed text-zinc-400">
        Nota, sinal e preço justo são calculados automaticamente a partir de dados públicos e podem
        ter erros ou atraso. Servem para estudo e não são recomendação de compra ou venda.
        Resultado passado não garante resultado futuro.
      </p>
    </Shell>
  );
}
