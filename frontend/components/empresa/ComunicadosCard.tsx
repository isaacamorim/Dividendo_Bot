"use client";

import { useState } from "react";
import { ComunicadosResponse } from "@/types/empresa";
import { useApi } from "@/hooks/useApi";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Icon from "@/components/ui/Icon";
import { Avisos, ErroBloco, Esqueleto } from "./Estados";
import { diaMesAno } from "./formato";

const PRIMEIROS = 5;

// A CVM manda alguns títulos com "&" escrito como código, às vezes sem o ponto e vírgula.
const limpar = (t: string) => t.replace(/&amp;?/g, "&");

export default function ComunicadosCard({ ticker }: { ticker: string }) {
  const { dados, erro, carregando, tentarDeNovo } = useApi<ComunicadosResponse>(
    `/empresa/${encodeURIComponent(ticker)}/comunicados?limite=20`,
  );
  const [todos, setTodos] = useState(false);
  const lista = dados?.comunicados ?? [];
  return (
    <Card titulo="Comunicados à CVM">
      {carregando ? (
        <Esqueleto texto="Carregando comunicados..." altura="h-40" />
      ) : erro === "falha" ? (
        <ErroBloco
          texto="Não conseguimos carregar os comunicados agora."
          onTentar={tentarDeNovo}
        />
      ) : !lista.length ? (
        <p className="text-sm text-zinc-400">
          {dados?.avisos?.length ? dados.avisos.join(" ") : "Não há comunicados recentes."}
        </p>
      ) : (
        <div className="space-y-3">
          <ul id="lista-comunicados">
            {(todos ? lista : lista.slice(0, PRIMEIROS)).map((c, i) => {
              const texto = (
                <>
                  <span className="block text-xs text-zinc-400">
                    {diaMesAno(c.data)}
                    {c.categoria && ` · ${c.categoria}`}
                  </span>
                  <span className="mt-0.5 block break-words text-[13px] text-zinc-100">
                    {limpar(c.titulo)}
                  </span>
                </>
              );
              return (
                <li key={`${c.data}-${i}`} className="border-t border-line first:border-t-0">
                  {c.link?.startsWith("https://") ? (
                    <a
                      href={c.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex min-h-[44px] items-center gap-3 rounded-md px-1 py-2.5 transition-colors hover:bg-zinc-800/50"
                    >
                      <span className="mr-auto min-w-0">{texto}</span>
                      <Icon name="external" className="text-zinc-400" />
                      <span className="sr-only">(abre em outra aba)</span>
                    </a>
                  ) : (
                    <div className="px-1 py-2.5">{texto}</div>
                  )}
                </li>
              );
            })}
          </ul>
          {lista.length > PRIMEIROS && (
            <Button
              className="w-full sm:w-auto"
              aria-expanded={todos}
              aria-controls="lista-comunicados"
              onClick={() => setTodos(!todos)}
            >
              {todos ? "Ver menos" : `Ver os ${lista.length} mais recentes`}
            </Button>
          )}
          <Avisos avisos={dados?.avisos} />
        </div>
      )}
    </Card>
  );
}
