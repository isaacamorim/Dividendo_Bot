"use client";

import { ReactNode } from "react";
import Link from "next/link";
import { BalancosResponse, Empresa, ProventosResponse } from "@/types/empresa";
import { useApi } from "@/hooks/useApi";
import Shell from "@/components/Shell";
import { botaoCls } from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { Avisos, ErroBloco, Esqueleto } from "./Estados";
import Atalhos from "./Atalhos";
import BotaoGpt from "./BotaoGpt";
import Cabecalho from "./Cabecalho";
import ComparacaoCard from "./ComparacaoCard";
import ComunicadosCard from "./ComunicadosCard";
import EvolucaoNota from "./EvolucaoNota";
import GraficoPreco from "./GraficoPreco";
import HistoricoIndicadores from "./HistoricoIndicadores";
import IndicadoresCard from "./IndicadoresCard";
import MinhaPosicaoCard from "./MinhaPosicaoCard";
import NegocioCards from "./NegocioCards";
import PrecoReferencias from "./PrecoReferencias";
import ProventosCard from "./ProventosCard";
import Rentabilidade from "./Rentabilidade";
import ResultadosCard from "./ResultadosCard";
import { Acionistas, Checklist, Sobre } from "./SobreEmpresa";
import { diaMesAno } from "./formato";

/** Parte da página que os atalhos alcançam. A margem de rolagem desconta as barras fixas. */
function Parte({ id, titulo, children }: { id: string; titulo: string; children: ReactNode }) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-titulo`}
      className="scroll-mt-[108px] space-y-5 pt-5"
    >
      <h2
        id={`${id}-titulo`}
        tabIndex={-1}
        className="w-fit rounded text-lg font-semibold leading-snug tracking-tight text-zinc-50"
      >
        {titulo}
      </h2>
      {children}
    </section>
  );
}

export default function EmpresaDetalhe({ ticker }: { ticker: string }) {
  const caminho = `/empresa/${encodeURIComponent(ticker)}`;
  const { dados, erro, carregando, tentarDeNovo } = useApi<Empresa>(caminho);
  const balancos = useApi<BalancosResponse>(`${caminho}/balancos`);
  const proventos = useApi<ProventosResponse>(`/proventos/${encodeURIComponent(ticker)}`);
  const bal = balancos.dados?.disponivel ? balancos.dados : null;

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

  const partes: [string, string][] = [
    ["dividendos", "Dividendos"],
    ["preco", "Preço"],
    ["comparacao", "Comparação"],
    ["indicadores", "Indicadores"],
    ...(bal ? ([["resultados", "Resultados"]] as [string, string][]) : []),
    ["nota", "Nota do bot"],
    bal ? ["sobre", "Sobre a empresa"] : ["sobre", "Comunicados"],
  ];

  return (
    <Shell titulo={ticker} acoes={<BotaoGpt ticker={ticker} />}>
      {carregando ? (
        <Esqueleto texto="Carregando dados da empresa..." altura="h-64" />
      ) : dados ? (
        <Cabecalho empresa={dados} proventos={proventos.dados} checklist={bal?.checklist} />
      ) : (
        <Card>
          <ErroBloco
            texto="Não conseguimos carregar os dados da empresa agora. O restante da página continua funcionando."
            onTentar={tentarDeNovo}
          />
        </Card>
      )}
      {dados && <Atalhos itens={partes} />}
      {dados && <Avisos avisos={dados.avisos} />}
      {dados?.minha_posicao && <MinhaPosicaoCard posicao={dados.minha_posicao} />}

      <Parte id="dividendos" titulo="Dividendos">
        <ProventosCard proventos={proventos} qtd={dados?.minha_posicao?.qtd} />
      </Parte>

      <Parte id="preco" titulo="Preço">
        <GraficoPreco ticker={ticker} />
        {dados && (
          <>
            <Rentabilidade valores={dados.rentabilidade} />
            <PrecoReferencias empresa={dados} />
          </>
        )}
      </Parte>

      {dados && (
        <>
          <Parte id="comparacao" titulo="Comparação com outros investimentos">
            <ComparacaoCard ticker={ticker} fii={dados.tipo === "FII"} />
          </Parte>
          <Parte id="indicadores" titulo="Indicadores">
            {/* Espera os balanços para os números não trocarem de fonte na frente da pessoa. */}
            {balancos.carregando ? (
              <Esqueleto texto="Carregando indicadores..." altura="h-80" />
            ) : (
              <>
                {bal && <Checklist itens={bal.checklist} />}
                <IndicadoresCard empresa={dados} atual={bal?.atual} />
                <NegocioCards empresa={dados} atual={bal?.atual} />
                {!bal && !balancos.erro && (
                  <p className="text-xs text-zinc-400">{balancos.dados?.avisos?.join(" ")}</p>
                )}
              </>
            )}
          </Parte>
        </>
      )}

      {balancos.erro === "falha" ? (
        <Card titulo="Balanços">
          <ErroBloco
            texto="Não conseguimos carregar os balanços agora."
            onTentar={balancos.tentarDeNovo}
          />
        </Card>
      ) : (
        bal && (
          <Parte id="resultados" titulo="Resultados ao longo do tempo">
            <Avisos avisos={bal.avisos} />
            <ResultadosCard d={bal} />
            <HistoricoIndicadores d={bal} />
          </Parte>
        )
      )}

      <Parte id="nota" titulo="Nota do bot">
        <EvolucaoNota ticker={ticker} agora={dados?.analise?.origem === "agora"} />
      </Parte>

      <Parte id="sobre" titulo={bal ? "Sobre a empresa" : "Comunicados"}>
        {bal && (
          <>
            <div className="grid items-start gap-6 empty:hidden lg:grid-cols-2">
              <Sobre sobre={bal.sobre} />
              <Acionistas lista={bal.acionistas} />
            </div>
            {bal.atualizado_ate && (
              <p className="text-xs text-zinc-400">
                Balanços entregues à CVM até {diaMesAno(bal.atualizado_ate)}.
              </p>
            )}
          </>
        )}
        <ComunicadosCard ticker={ticker} />
      </Parte>

      <p className="border-t border-line pt-4 text-xs leading-relaxed text-zinc-400">
        Nota, sinal e preço justo são calculados automaticamente a partir de dados públicos e podem
        ter erros ou atraso. Servem para estudo e não são recomendação de compra ou venda.
        Resultado passado não garante resultado futuro.
      </p>
    </Shell>
  );
}
