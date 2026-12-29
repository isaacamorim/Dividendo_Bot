"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Me, ScanLatest } from "@/types";
import { useAuth } from "@/hooks/useAuth";
import KPICards from "@/components/KPICards";
import Top5Cards from "@/components/Top5Cards";
import ScanTable from "@/components/ScanTable";
import AlertaBadge from "@/components/AlertaBadge";
import Shell from "@/components/Shell";
import Button from "@/components/ui/Button";
import Carregando from "@/components/ui/Carregando";
import Icon, { IconName } from "@/components/ui/Icon";

const API = process.env.NEXT_PUBLIC_API_URL || "";

const LINKS: { href: string; rotulo: string; icone: IconName; soGestao?: boolean }[] = [
  { href: "/dashboard/historico", rotulo: "Ver histórico", icone: "chart" },
  { href: "/dashboard/carteira", rotulo: "Minha Carteira", icone: "wallet" },
  { href: "/dashboard/dividendos", rotulo: "Dividendos", icone: "doc" },
  { href: "/dashboard/backtest", rotulo: "Backtest", icone: "pulse" },
  { href: "/dashboard/watchlist", rotulo: "Watchlist", icone: "layers" },
  { href: "/dashboard/usuarios", rotulo: "Usuários", icone: "user", soGestao: true },
];

const linkBarraCls =
  "flex items-center gap-1 whitespace-nowrap text-[13px] text-zinc-400 transition-colors hover:text-zinc-50";

// Item do drawer mobile — alvo de toque >= 44px
const menuItemCls =
  "flex min-h-[48px] w-full items-center gap-3 border-b border-line text-[15px] text-zinc-200 transition-colors hover:text-zinc-50";

export default function Dashboard() {
  const router = useRouter();
  const { logout } = useAuth();
  const [dados, setDados] = useState<ScanLatest | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [escaneando, setEscaneando] = useState(false);
  const [me, setMe] = useState<Me | null>(null);
  const [menuAberto, setMenuAberto] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const resp = await fetch(`${API}/scan/latest`, { credentials: "include" });
      if (resp.status === 401) {
        router.push("/login");
        return;
      }
      setDados(await resp.json());
    } catch {
      // silencioso — mantém o estado anterior
    } finally {
      setCarregando(false);
    }
  }, [router]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  useEffect(() => {
    fetch(`${API}/auth/me`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setMe(d))
      .catch(() => {});
  }, []);

  const podeEditar = me ? me.role !== "leitor" : true;
  const podeGerirUsuarios = me?.role === "admin" || me?.role === "gestor";

  async function atualizar() {
    setEscaneando(true);
    try {
      const resp = await fetch(`${API}/scan/run`, {
        method: "POST",
        credentials: "include",
      });
      if (resp.status === 401) {
        router.push("/login");
        return;
      }
      await carregar();
    } catch {
      // silencioso
    } finally {
      setEscaneando(false);
    }
  }

  const cont = { buy: 0, hold: 0, sell: 0 };
  dados?.resultados.forEach((r) => {
    if (r.sinal === "BUY") cont.buy++;
    else if (r.sinal === "SELL") cont.sell++;
    else cont.hold++;
  });

  const links = LINKS.filter((l) => !l.soGestao || podeGerirUsuarios);

  const barra = (
    <>
      {/* Navegação desktop (lg+) */}
      <nav className="hidden items-center gap-6 lg:flex">
        {links.map((l) => (
          <Link key={l.href} href={l.href} className={linkBarraCls}>
            {l.rotulo}
          </Link>
        ))}
        <a
          href="https://www.trader-on.com"
          target="_blank"
          rel="noopener noreferrer"
          className={linkBarraCls}
        >
          Tradeon <Icon name="external" size={13} />
        </a>
      </nav>
      <div className="ml-auto flex items-center gap-1">
        <AlertaBadge />
        <Button variant="ghost" icon="logout" onClick={logout} className="max-lg:hidden">
          Sair
        </Button>
        {/* Hamburger mobile (<lg) */}
        <button
          type="button"
          onClick={() => setMenuAberto(true)}
          aria-label="Abrir menu"
          className="-mr-2 flex h-11 w-11 items-center justify-center rounded-md text-zinc-300 transition-colors hover:bg-zinc-800 lg:hidden"
        >
          <Icon name="menu" size={22} />
        </button>
      </div>
    </>
  );

  return (
    <Shell
      titulo="Dividend Bot B3 — B3 Scanner"
      barra={barra}
      acoes={
        podeEditar && (
          <Button
            variant="primary"
            size="md"
            icon="refresh"
            girando={escaneando}
            onClick={atualizar}
            disabled={escaneando}
            className="max-lg:hidden"
          >
            {escaneando ? "Escaneando... (~30s)" : "Atualizar agora"}
          </Button>
        )
      }
    >
      {/* Drawer de navegação mobile (<lg) */}
      {menuAberto && (
        <div className="fixed inset-0 z-50 !mt-0 flex justify-end lg:hidden">
          <div
            className="absolute inset-0 bg-black/60"
            onClick={() => setMenuAberto(false)}
            aria-hidden
          />
          <aside className="relative flex h-full w-72 max-w-[80vw] flex-col overflow-y-auto border-l border-line bg-surface-2 p-4 shadow-pop">
            <div className="mb-2 flex items-center justify-between">
              <span className="eyebrow">Menu</span>
              <Button variant="ghost" onClick={() => setMenuAberto(false)}>
                Fechar
              </Button>
            </div>
            <nav className="flex flex-col">
              {links.map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  onClick={() => setMenuAberto(false)}
                  className={menuItemCls}
                >
                  <Icon name={l.icone} size={20} className="text-zinc-400" />
                  {l.rotulo}
                </Link>
              ))}
              <a
                href="https://www.trader-on.com"
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setMenuAberto(false)}
                className={menuItemCls}
              >
                <Icon name="external" size={20} className="text-zinc-400" />
                Tradeon
              </a>
              <button type="button" onClick={logout} className={menuItemCls}>
                <Icon name="logout" size={20} className="text-zinc-400" />
                Sair
              </button>
              {podeEditar && (
                <Button
                  variant="primary"
                  size="md"
                  icon="refresh"
                  girando={escaneando}
                  onClick={() => {
                    setMenuAberto(false);
                    atualizar();
                  }}
                  disabled={escaneando}
                  className="mt-5"
                >
                  {escaneando ? "Escaneando... (~30s)" : "Atualizar agora"}
                </Button>
              )}
            </nav>
          </aside>
        </div>
      )}

      {carregando ? (
        <Carregando texto="Carregando dados..." />
      ) : dados ? (
        <div className="space-y-8">
          <KPICards
            buy={cont.buy}
            hold={cont.hold}
            sell={cont.sell}
            ultima_atualizacao={dados.data}
          />
          <section>
            <h2 className="eyebrow mb-3">Top 5 Oportunidades</h2>
            <Top5Cards resultados={dados.top5.length ? dados.top5 : dados.resultados} />
          </section>
          <section>
            <h2 className="eyebrow mb-3">Scan ({dados.resultados.length} ativos)</h2>
            <ScanTable resultados={dados.resultados} />
          </section>
        </div>
      ) : (
        <div className="text-zinc-400">Sem dados disponíveis.</div>
      )}
    </Shell>
  );
}
