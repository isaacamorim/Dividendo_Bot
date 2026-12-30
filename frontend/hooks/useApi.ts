"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const API = process.env.NEXT_PUBLIC_API_URL || "";

type Estado<T> = {
  /** Caminho a que `dados` e `erro` se referem. */
  de: string | null;
  dados: T | null;
  erro: "nao_encontrado" | "falha" | null;
};

/** GET com estado próprio, para cada bloco da tela carregar e falhar sozinho.
 *  Ao trocar o caminho, `dados` guarda a resposta anterior até a nova chegar.
 *  Sessão vencida (401) leva ao login. Caminho null não busca nada. */
export function useApi<T>(caminho: string | null) {
  const router = useRouter();
  const [estado, setEstado] = useState<Estado<T>>({ de: null, dados: null, erro: null });
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    if (caminho == null) return;
    const ctrl = new AbortController();
    (async () => {
      try {
        const resp = await fetch(`${API}${caminho}`, {
          credentials: "include",
          signal: ctrl.signal,
        });
        if (resp.status === 401) {
          router.replace("/login");
          return;
        }
        if (!resp.ok) {
          // 400 é código em formato inválido: para quem usa, também não existe.
          const erro = resp.status === 404 || resp.status === 400 ? "nao_encontrado" : "falha";
          if (!ctrl.signal.aborted) setEstado({ de: caminho, dados: null, erro });
          return;
        }
        const dados: T = await resp.json();
        if (!ctrl.signal.aborted) setEstado({ de: caminho, dados, erro: null });
      } catch {
        if (!ctrl.signal.aborted) setEstado({ de: caminho, dados: null, erro: "falha" });
      }
    })();
    return () => ctrl.abort();
  }, [caminho, tentativa, router]);

  const tentarDeNovo = useCallback(() => {
    setEstado({ de: null, dados: null, erro: null });
    setTentativa((n) => n + 1);
  }, []);

  return {
    dados: estado.dados,
    erro: estado.de === caminho ? estado.erro : null,
    carregando: caminho != null && estado.de !== caminho,
    tentarDeNovo,
  };
}
