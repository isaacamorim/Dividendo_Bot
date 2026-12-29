"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ProventoNaoRegistrado, ProventosCarteira } from "@/types/proventos";
import { pct, reais } from "@/components/proventos/formato";
import { RecebidosPorAno, RecebidosPorMes } from "@/components/proventos/GraficoRecebidos";
import NaoRegistrados from "@/components/proventos/NaoRegistrados";
import ProventosPorAtivo from "@/components/proventos/ProventosPorAtivo";
import RegistrarProventoModal from "@/components/proventos/RegistrarProventoModal";
import Shell from "@/components/Shell";
import Button, { botaoCls } from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Carregando from "@/components/ui/Carregando";
import Icon from "@/components/ui/Icon";
import MetricGrid from "@/components/ui/MetricGrid";

const API = process.env.NEXT_PUBLIC_API_URL || "";

export default function Dividendos() {
  const router = useRouter();
  const [dados, setDados] = useState<ProventosCarteira | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(false);
  const [registrando, setRegistrando] = useState<ProventoNaoRegistrado | null>(null);
  const [msg, setMsg] = useState("");

  const carregar = useCallback(async () => {
    setErro(false);
    try {
      const resp = await fetch(`${API}/proventos/carteira`, { credentials: "include" });
      if (resp.status === 401) return router.push("/login");
      if (!resp.ok) throw new Error();
      setDados(await resp.json());
    } catch {
      setErro(true);
    } finally {
      setCarregando(false);
    }
  }, [router]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(""), 6000);
    return () => clearTimeout(t);
  }, [msg]);

  const pendentes = dados?.nao_registrados ?? [];

  return (
    <Shell
      titulo="Dividendos"
      sub={<p className="mt-1 text-sm text-zinc-400">O que a sua carteira já pagou a você.</p>}
    >
      {erro && (
        <Card className="flex flex-wrap items-center justify-between gap-3 text-sm text-zinc-200">
          <span role="alert">Não foi possível carregar seus dividendos.</span>
          <Button
            icon="refresh"
            onClick={() => {
              setCarregando(!dados);
              carregar();
            }}
          >
            Tentar de novo
          </Button>
        </Card>
      )}

      {carregando ? (
        <Carregando texto="Carregando dividendos... A primeira consulta pode levar alguns segundos." />
      ) : !dados ? null : !dados.por_ativo.length ? (
        <Card className="space-y-4 text-sm text-zinc-300">
          <p>
            Sua carteira está vazia. Adicione suas ações e FIIs para acompanhar aqui os dividendos
            recebidos e a renda estimada.
          </p>
          <Link href="/dashboard/carteira" className={botaoCls({ variant: "primary", size: "md" })}>
            Ir para Minha Carteira
          </Link>
        </Card>
      ) : (
        <div className="space-y-8">
          <section className="space-y-3">
            <MetricGrid
              colunas="grid-cols-2 lg:grid-cols-4"
              itens={[
                { label: "Últimos 12 meses", value: reais(dados.recebido_12m), cor: "text-up" },
                { label: "Total recebido", value: reais(dados.recebido_total) },
                { label: "Yield sobre o custo", value: pct(dados.yield_custo_pct) },
                { label: "Renda anual estimada", value: reais(dados.renda_anual_estimada) },
              ]}
            />
            <p className="text-xs text-zinc-400">
              Yield sobre o custo: o que você registrou nos últimos 12 meses dividido pelo valor
              investido nos ativos que ainda tem. Renda anual estimada: repete os proventos dos
              últimos 12 meses, antes do imposto, para a sua quantidade atual. É uma conta sobre o
              passado, não uma promessa.
            </p>
            {pendentes.length > 0 && (
              <a
                href="#nao-registrados"
                className="flex min-h-[44px] items-center gap-2 rounded-md border border-line bg-surface-2 px-4 py-2.5 text-sm text-zinc-200 transition-colors hover:border-zinc-600"
              >
                <Icon name="info" className="text-brand-400" />
                {pendentes.length === 1
                  ? "1 provento parece não registrado. Ver qual é"
                  : `${pendentes.length} proventos parecem não registrados. Ver quais são`}
              </a>
            )}
            {dados.avisos.map((a) => (
              <p key={a} className="flex gap-2 rounded-md bg-wait/10 px-4 py-3 text-[13px] text-wait">
                <Icon name="alert" className="mt-0.5" />
                <span>{a}</span>
              </p>
            ))}
          </section>

          {dados.por_mes.length > 0 ? (
            <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              <RecebidosPorMes porMes={dados.por_mes} />
              <RecebidosPorAno porAno={dados.por_ano} />
            </div>
          ) : (
            <Card className="text-sm text-zinc-300">
              Você ainda não registrou nenhum dividendo recebido. Os gráficos aparecem a partir do
              primeiro registro
              {pendentes.length > 0 && ", que você pode fazer pela lista no fim desta página"}.
            </Card>
          )}

          <section>
            <h2 className="eyebrow mb-3">Por ativo</h2>
            <ProventosPorAtivo ativos={dados.por_ativo} />
          </section>

          <section id="nao-registrados" className="scroll-mt-20">
            <h2 className="eyebrow mb-2">Parecem não registrados ({pendentes.length})</h2>
            <p className="mb-3 text-[13px] text-zinc-400">
              Proventos de ativos que você já tinha na data-com e que não achamos nos seus registros.
              O Yahoo não informa o dia do pagamento, e a comparação pode errar: confira no extrato
              da corretora. Nada é registrado sem a sua confirmação.
            </p>
            <NaoRegistrados
              itens={pendentes}
              onRegistrar={(p) => {
                setMsg("");
                setRegistrando(p);
              }}
            />
          </section>
        </div>
      )}

      {/* Fixo no rodapé: quem registra pode estar em qualquer ponto da lista. */}
      <div
        role="status"
        className="pointer-events-none fixed inset-x-4 bottom-4 z-30 flex justify-center"
      >
        {msg && (
          <span className="flex items-center gap-2 rounded-md border border-line bg-surface-2 px-4 py-3 text-sm text-up shadow-pop">
            <Icon name="check" /> {msg}
          </span>
        )}
      </div>

      {registrando && (
        <RegistrarProventoModal
          key={`${registrando.ticker}-${registrando.data_ex}`}
          provento={registrando}
          onFechar={() => setRegistrando(null)}
          onRegistrado={() => {
            setMsg(`Provento de ${registrando.ticker} registrado.`);
            setRegistrando(null);
            carregar();
          }}
        />
      )}
    </Shell>
  );
}
