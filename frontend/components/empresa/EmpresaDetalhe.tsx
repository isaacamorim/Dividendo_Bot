"use client";

import { ReactNode } from "react";
import Link from "next/link";
import { BalancosResponse, Empresa } from "@/types/empresa";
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

/** Parte da página que os atalhos alcançam. A margem de rolagem desconta a barra fixa. */
function Parte({ id, rotulo, children }: { id: string; rotulo: string; children: ReactNode }) {
  return (
    <section
      id={id}
      aria-label={rotulo}
      tabIndex={-1}
      className="scroll-mt-20 space-y-6 outline-none empty:hidden focus-visible:outline-none"
    >
      {children}
    </section>
  );
}

export default function EmpresaDetalhe({ ticker }: { ticker: string }) {
  const caminho = `/empresa/${encodeURIComponent(ticker)}`;
  const { dados, erro, carregando, tentarDeNovo } = useApi<Empresa>(caminho);
  const balancos = useApi<BalancosResponse>(`${caminho}/balancos`);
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
    ["preco", "Preço"],
    ["comparacao", "Comparação"],
    ["indicadores", "Indicadores"],
    ["dividendos", "Dividendos"],
    ["nota", "Nota do bot"],
    ...(bal ? ([["resultados", "Resultados"], ["sobre", "Sobre a empresa"]] as [string, string][]) : []),
    ["comunicados", "Comunicados"],
  ];

  return (
    <Shell titulo={`Detalhes de ${ticker}`} acoes={<BotaoGpt ticker={ticker} />}>
      {carregando ? (
        <Esqueleto texto="Carregando dados da empresa..." altura="h-40" />
      ) : dados ? (
        <>
          <Cabecalho empresa={dados} />
          <Avisos avisos={dados.avisos} />
          <Atalhos itens={partes} />
        </>
      ) : (
        <Card>
          <ErroBloco
            texto="Não conseguimos carregar os dados da empresa agora. O restante da página continua funcionando."
            onTentar={tentarDeNovo}
          />
        </Card>
      )}

      <Parte id="preco" rotulo="Preço">
        <GraficoPreco ticker={ticker} />
        {dados && (
          <>
            <Rentabilidade valores={dados.rentabilidade} />
            <PrecoReferencias empresa={dados} />
            {dados.minha_posicao && <MinhaPosicaoCard posicao={dados.minha_posicao} />}
          </>
        )}
      </Parte>

      {dados && (
        <>
          <Parte id="comparacao" rotulo="Comparação">
            <ComparacaoCard ticker={ticker} fii={dados.tipo === "FII"} />
          </Parte>
          <Parte id="indicadores" rotulo="Indicadores">
            <IndicadoresCard empresa={dados} temBalancos={!!bal} />
            {!balancos.carregando && <NegocioCards empresa={dados} atual={bal?.atual} />}
          </Parte>
        </>
      )}

      <Parte id="dividendos" rotulo="Dividendos">
        <ProventosCard ticker={ticker} qtd={dados?.minha_posicao?.qtd} />
      </Parte>
      <Parte id="nota" rotulo="Nota do bot">
        <EvolucaoNota ticker={ticker} />
      </Parte>

      {balancos.carregando ? (
        <Esqueleto texto="Carregando balanços..." altura="h-80" />
      ) : balancos.erro === "falha" ? (
        <Card titulo="Balanços">
          <ErroBloco
            texto="Não conseguimos carregar os balanços agora."
            onTentar={balancos.tentarDeNovo}
          />
        </Card>
      ) : bal ? (
        <>
          <Parte id="resultados" rotulo="Resultados">
            <Avisos avisos={bal.avisos} />
            <ResultadosCard d={bal} />
            <HistoricoIndicadores d={bal} />
          </Parte>
          <Parte id="sobre" rotulo="Sobre a empresa">
            <Checklist itens={bal.checklist} />
            <div className="grid items-start gap-6 empty:hidden lg:grid-cols-2">
              <Sobre sobre={bal.sobre} />
              <Acionistas lista={bal.acionistas} />
            </div>
            {bal.atualizado_ate && (
              <p className="text-xs text-zinc-400">
                Balanços entregues à CVM até {diaMesAno(bal.atualizado_ate)}.
              </p>
            )}
          </Parte>
        </>
      ) : (
        <Avisos avisos={balancos.dados?.avisos} />
      )}

      <Parte id="comunicados" rotulo="Comunicados">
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
