"use client";

import { useState } from "react";
import { Me } from "@/types";
import { useApi } from "@/hooks/useApi";
import GptAnaliseModal from "@/components/GptAnaliseModal";
import Button from "@/components/ui/Button";

const PODEM_USAR = ["admin", "gestor", "operador"];

/** Só aparece para quem a API deixa usar; o leitor nem vê o botão. */
export default function BotaoGpt({ ticker }: { ticker: string }) {
  const { dados: me } = useApi<Me>("/auth/me");
  const [aberto, setAberto] = useState(false);
  if (!me || !PODEM_USAR.includes(me.role)) return null;
  return (
    <>
      <Button variant="primary" size="md" icon="spark" onClick={() => setAberto(true)}>
        Análise GPT
      </Button>
      {aberto && <GptAnaliseModal ticker={ticker} onClose={() => setAberto(false)} />}
    </>
  );
}
